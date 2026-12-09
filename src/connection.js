// -----------------------------------------------------------------------------
// One TCP connection to mochad, kept open for life: mochad pushes every X10
// event to its clients as text lines, and takes commands on the same socket.
//
// Reconnects with a growing delay (1 s, 2 s, 4 s... 60 s), reset only once
// mochad has answered: a port that accepts then closes at once (a proxy in
// front of a mochad that restarts) keeps backing off instead of looping.
// Events: 'open' (socket connected: send the first command), 'up' (first
// line received: mochad answers), 'down' (error), 'line' (string).
// -----------------------------------------------------------------------------

import { EventEmitter } from 'node:events';
import net from 'node:net';

export const DEFAULT_TIMINGS = {
  connectTimeout: 5000,
  retryBase: 1000,
  retryMax: 60000,
};

// A line longer than this is not mochad talking: drop the buffer.
const MAX_LINE = 4096;

export class MochadConnection extends EventEmitter {
  /**
   * @param {object} options
   * @param {string} options.host
   * @param {number} options.port
   * @param {object} [options.timings] test seam
   * @param {Function} [options.createConnection] test seam (net.createConnection)
   */
  constructor({ host, port, timings = {}, createConnection = net.createConnection }) {
    super();
    this.host = host;
    this.port = port;
    this.timings = { ...DEFAULT_TIMINGS, ...timings };
    this.createConnection = createConnection;
    this.socket = null;
    this.connected = false; // socket open
    this.ready = false; // mochad answered on this socket
    this.stopped = true;
    this.attempt = 0;
    this.retryTimer = null;
    this.buffer = '';
  }

  start() {
    if (!this.stopped) {
      return;
    }
    this.stopped = false;
    this.open();
  }

  /** Closes the socket and stops reconnecting. */
  stop() {
    this.stopped = true;
    clearTimeout(this.retryTimer);
    this.retryTimer = null;
    if (this.socket) {
      this.socket.destroy();
      this.socket = null;
    }
    this.connected = false;
    this.ready = false;
  }

  /**
   * Skips the remaining delay and tries now (the user asked for a test). A
   * socket open but still silent is replaced by a new one.
   */
  retryNow() {
    if (this.stopped || this.ready) {
      return;
    }
    if (this.socket) {
      if (!this.connected) {
        return; // connecting: its own timeout applies
      }
      const silent = this.socket;
      this.socket = null; // its 'close' is then ignored
      this.connected = false;
      silent.destroy();
    }
    clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.open();
  }

  /**
   * Resolves once mochad answers, rejects after `timeout` ms.
   * @param {number} timeout
   */
  waitUp(timeout) {
    if (this.ready) {
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.off('up', onUp);
        reject(new Error('mochad did not answer'));
      }, timeout);
      const onUp = () => {
        clearTimeout(timer);
        resolve();
      };
      this.once('up', onUp);
    });
  }

  open() {
    this.buffer = '';
    let settled = false;
    const socket = this.createConnection({ host: this.host, port: this.port });
    this.socket = socket;
    socket.setEncoding('utf8');
    socket.setTimeout(this.timings.connectTimeout);
    socket.once('connect', () => {
      settled = true;
      // The timeout stays armed until mochad's first line (receive): a mochad
      // that accepts but never answers (past its 32 clients it keeps the
      // socket without serving it, or stuck on USB) is closed and retried.
      socket.setNoDelay(true);
      // mochad says nothing while the house is quiet: keep-alive detects a
      // host that went away without closing.
      socket.setKeepAlive(true, 60000);
      this.connected = true;
      this.emit('open');
    });
    socket.on('data', (chunk) => this.receive(chunk));
    socket.on('timeout', () => {
      if (!settled) {
        socket.destroy(new Error(`connection timed out after ${this.timings.connectTimeout} ms`));
      } else if (!this.ready) {
        socket.destroy(new Error(`mochad did not answer in ${this.timings.connectTimeout} ms`));
      }
    });
    socket.on('error', () => {}); // 'close' follows, with the error
    socket.once('close', () => {
      const error = socket.errored ?? new Error('connection closed by mochad');
      if (this.socket !== socket) {
        return;
      }
      this.socket = null;
      const wasConnected = this.ready;
      this.connected = false;
      this.ready = false;
      if (this.stopped) {
        return;
      }
      this.emit('down', error, wasConnected);
      this.scheduleRetry();
    });
  }

  scheduleRetry() {
    const delay = Math.min(this.timings.retryMax, this.timings.retryBase * 2 ** this.attempt);
    this.attempt += 1;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (!this.stopped) {
        this.open();
      }
    }, delay);
    this.retryTimer.unref?.();
  }

  receive(chunk) {
    if (!this.ready) {
      this.ready = true;
      this.attempt = 0;
      this.socket?.setTimeout(0);
      this.emit('up');
    }
    this.buffer += chunk;
    const lines = this.buffer.split(/\r?\n/);
    this.buffer = lines.pop();
    if (this.buffer.length > MAX_LINE) {
      this.buffer = '';
    }
    for (const line of lines) {
      if (line.trim()) {
        this.emit('line', line);
      }
    }
  }

  /**
   * Sends command lines (mochad reads one command per line).
   * @param {string[]} lines
   */
  send(lines) {
    if (!this.connected || !this.socket) {
      return Promise.reject(new Error('not connected to mochad'));
    }
    const socket = this.socket;
    return new Promise((resolve, reject) => {
      socket.write(`${lines.join('\n')}\n`, (err) => (err ? reject(err) : resolve()));
    });
  }
}
