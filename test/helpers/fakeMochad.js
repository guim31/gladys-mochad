// -----------------------------------------------------------------------------
// A fake mochad on the loopback interface, faithful to mochad 0.1.x where the
// integration depends on it (formats read in mochad's encode.c, decode.c and
// x10state.c):
//
// - every line it writes starts with "MM/DD HH:MM:SS ";
// - a command is echoed to EVERY client as the Tx lines the controller sends
//   ("pl a1 on" → "Tx PL HouseUnit: A1" then "Tx PL House: A Func: On");
// - "st" answers the status dump to the asking client only;
// - commands are case-insensitive, one per line ("\n", "\r" or "\0");
// - unknown commands are ignored without an answer;
// - an RF on/off/dim/bright, received or sent, is copied on the power line
//   (the RF to PL repeater, on by default for every house code: Tx PL lines);
// - the same RF frame within 650 ms is dropped (dup_filter), for what the fake
//   sends; `inject` plays every frame, repeats included;
// - Dim and Bright do not end the address selection (mochad's state only).
//
// `inject(line)` plays what the controller receives (an "Rx ..." line).
// -----------------------------------------------------------------------------

import net from 'node:net';

const FUNCNAMES = {
  ON: 'On',
  OFF: 'Off',
  DIM: 'Dim',
  BRIGHT: 'Bright',
  ALL_UNITS_OFF: 'All units off',
  ALL_LIGHTS_ON: 'All lights on',
  ALL_LIGHTS_OFF: 'All lights off',
};

const hex = (value) => value.toString(16).toUpperCase().padStart(2, '0');

export async function createFakeMochad({
  host = '127.0.0.1',
  port: fixedPort = 0,
  repeater = true,
} = {}) {
  const clients = new Set();
  const received = []; // every command line received, as sent
  // x10state.c, reduced: on/off per house and unit, the selection, sensors.
  const state = new Map(); // 'A1' → '0' | '1'
  const selected = new Map(); // 'A' → { units: Set, afterFunction }
  const sensors = new Map(); // 'C61B00' → last function name
  let server = null;
  let port = fixedPort;

  const stamp = () => '12/07 20:49:10 ';
  const write = (socket, text) => socket.write(`${stamp()}${text}\n`);
  const broadcast = (text) => {
    for (const socket of clients) {
      write(socket, text);
    }
  };

  const select = (house, unit) => {
    const entry = selected.get(house) ?? { units: new Set(), afterFunction: false };
    if (entry.afterFunction) {
      entry.units = new Set();
      entry.afterFunction = false;
    }
    entry.units.add(unit);
    selected.set(house, entry);
  };
  const houseFunc = (house, func) => {
    const entry = selected.get(house) ?? { units: new Set(), afterFunction: false };
    // decode.c: a Dim/Bright (code 0x02) calls no hua_* function.
    if (func !== 'Dim' && func !== 'Bright') {
      entry.afterFunction = true;
    }
    selected.set(house, entry);
    if (func === 'On' || func === 'Off') {
      for (const unit of entry.units) {
        state.set(`${house}${unit}`, func === 'On' ? '1' : '0');
      }
    } else if (func.startsWith('All')) {
      for (let unit = 1; unit <= 16; unit += 1) {
        state.set(`${house}${unit}`, func === 'All lights on' ? '1' : '0');
      }
    }
  };

  /** Applies a line to the reduced state, as mochad's decoder does. */
  const track = (line) => {
    let match = line.match(/^[RT]x (?:PL|RF) HouseUnit: ([A-P])(\d+)(?: Func: (On|Off))?$/);
    if (match) {
      select(match[1], Number(match[2]));
      if (match[3]) {
        houseFunc(match[1], match[3]);
      }
      return;
    }
    match = line.match(/^[RT]x PL HouseUnit: ([A-P])(\d+) Func: .* Data: (\w\w) Command: 31$/);
    if (match) {
      selected.set(match[1], { units: new Set([Number(match[2])]), afterFunction: true });
      state.set(`${match[1]}${match[2]}`, parseInt(match[3], 16) > 0 ? '1' : '0');
      return;
    }
    match = line.match(/^[RT]x PL House: ([A-P]) Func: ([A-Za-z ]+?)(?:\(\d+\))?$/);
    if (match) {
      houseFunc(match[1], match[2]);
      return;
    }
    match = line.match(/^[RT]x RFSEC Addr: (?:0x(\w\w)|(\w\w):(\w\w):(\w\w)) Func: (\S+)$/);
    if (match) {
      const address = match[1] ? `0000${match[1]}` : `${match[2]}${match[3]}${match[4]}`;
      sensors.set(address, match[5]);
    }
  };

  const emit = (line) => {
    track(line);
    broadcast(line);
    if (!repeater) {
      return;
    }
    // decode.c, cm15a_decode_rf: RfToPl16 is 0xFFFF by default.
    let match = line.match(/^[RT]x RF HouseUnit: ([A-P]\d+) Func: (On|Off)$/);
    if (match) {
      emit(`Tx PL HouseUnit: ${match[1]}`);
      emit(`Tx PL House: ${match[1][0]} Func: ${match[2]}`);
      return;
    }
    match = line.match(/^[RT]x RF House: ([A-P]) Func: (Dim|Bright)$/);
    if (match) {
      emit(`Tx PL House: ${match[1]} Func: ${match[2]}(1)`);
    }
  };

  const lastRf = new Map(); // dup_filter: frame → time
  const emitRf = (line) => {
    const now = Date.now();
    if (now - (lastRf.get(line) ?? -Infinity) < 650) {
      return;
    }
    lastRf.set(line, now);
    emit(line);
  };

  const statusDump = (socket) => {
    write(socket, 'Device selected');
    for (const [house, entry] of [...selected].sort()) {
      if (entry.units.size > 0) {
        write(socket, `House ${house}: ${[...entry.units].sort((a, b) => a - b).join(',')}`);
      }
    }
    write(socket, 'Device status');
    const houses = new Map();
    for (const [address, value] of state) {
      const house = address[0];
      houses.set(house, [...(houses.get(house) ?? []), [Number(address.slice(1)), value]]);
    }
    for (const [house, units] of [...houses].sort()) {
      const list = units.sort((a, b) => a[0] - b[0]).map(([unit, value]) => `${unit}=${value}`);
      write(socket, `House ${house}: ${list.join(',')}`);
    }
    write(socket, 'Security sensor status');
    for (const [address, func] of [...sensors].sort()) {
      write(socket, `Sensor addr: ${address} Last: 02:17 ${func} `);
    }
    write(socket, 'End status');
  };

  const command = (socket, raw) => {
    received.push(raw);
    const words = raw.toUpperCase().trim().split(/\s+/);
    const [verb, target, func, param] = words;
    if (verb === 'ST') {
      statusDump(socket);
      return;
    }
    const address = (target ?? '').match(/^([A-P])(\d{1,2})?$/);
    if (!address || (verb !== 'PL' && verb !== 'RF')) {
      return;
    }
    const [, house, unitText] = address;
    const unit = unitText ? Number(unitText) : null;
    if (verb === 'RF') {
      if (func === 'ON' || func === 'OFF') {
        emitRf(`Tx RF HouseUnit: ${house}${unit} Func: ${FUNCNAMES[func]}`);
      } else if (func === 'DIM' || func === 'BRIGHT') {
        emitRf(`Tx RF House: ${house} Func: ${FUNCNAMES[func]}`);
      }
      return;
    }
    if (unit === null) {
      if (FUNCNAMES[func]) {
        const count = func === 'DIM' || func === 'BRIGHT' ? `(${Number(param ?? 1) & 0x1f})` : '';
        emit(`Tx PL House: ${house} Func: ${FUNCNAMES[func]}${count}`);
      }
      return;
    }
    if (func === 'XDIM') {
      const level = Number(param ?? 1) & 0xff;
      emit(
        `Tx PL HouseUnit: ${house}${unit} Func: Ext code 1, data, control Data: ${hex(level)} Command: 31`,
      );
      return;
    }
    emit(`Tx PL HouseUnit: ${house}${unit}`);
    if (func === 'DIM' || func === 'BRIGHT') {
      emit(`Tx PL House: ${house} Func: ${FUNCNAMES[func]}(${Number(param ?? 1) & 0x1f})`);
    } else if (FUNCNAMES[func]) {
      emit(`Tx PL House: ${house} Func: ${FUNCNAMES[func]}`);
    }
  };

  const listen = () =>
    new Promise((resolve) => {
      server = net.createServer((socket) => {
        clients.add(socket);
        socket.setNoDelay(true);
        let buffer = '';
        socket.setEncoding('utf8');
        socket.on('data', (chunk) => {
          buffer += chunk;
          const parts = buffer.split(/[\n\r\0]/);
          buffer = parts.pop();
          for (const part of parts) {
            if (part.trim()) {
              command(socket, part);
            }
          }
        });
        socket.on('error', () => {});
        socket.on('close', () => clients.delete(socket));
      });
      server.listen(port, host, () => {
        port = server.address().port;
        resolve();
      });
    });

  await listen();

  return {
    get port() {
      return port;
    },
    get clients() {
      return clients.size;
    },
    received,
    state,
    /** What the controller receives (an "Rx ..." line), sent to every client. */
    inject(line) {
      emit(line);
    },
    /** Writes raw text to every client (split lines, noise). */
    raw(text) {
      for (const socket of clients) {
        socket.write(text);
      }
    },
    /** mochad stops (the CM15A was unplugged): clients cut, port closed. */
    async stop() {
      for (const socket of clients) {
        socket.destroy();
      }
      await new Promise((resolve) => server.close(resolve));
    },
    /** mochad comes back on the same port. */
    async restart() {
      await listen();
    },
  };
}
