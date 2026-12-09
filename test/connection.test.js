// -----------------------------------------------------------------------------
// The TCP connection to mochad: lines split across packets, a refused port,
// reconnection after mochad restarts.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MochadConnection } from '../src/connection.js';
import { createFakeMochad } from './helpers/fakeMochad.js';
import { TIMINGS, until } from './helpers/world.js';

test('lines split across packets are put back together', async (t) => {
  const mochad = await createFakeMochad();
  const connection = new MochadConnection({
    host: '127.0.0.1',
    port: mochad.port,
    timings: TIMINGS,
  });
  t.after(async () => {
    connection.stop();
    await mochad.stop();
  });
  const lines = [];
  connection.on('line', (line) => lines.push(line));
  connection.start();
  await until(() => connection.connected && mochad.clients === 1);
  mochad.raw('12/07 20:49:37 Rx RFSEC Addr: C6:1B');
  await new Promise((resolve) => setTimeout(resolve, 20));
  mochad.raw(':00 Func: Motion_alert_MS10A\r\n\n12/07 20:49:38 Rx PL HouseUnit: A1\n');
  await until(() => lines.length === 2);
  assert.deepEqual(lines, [
    '12/07 20:49:37 Rx RFSEC Addr: C6:1B:00 Func: Motion_alert_MS10A',
    '12/07 20:49:38 Rx PL HouseUnit: A1',
  ]);
});

test('a closed port: down, retried with a growing delay, up once mochad listens', async (t) => {
  const mochad = await createFakeMochad();
  const port = mochad.port;
  await mochad.stop();
  const connection = new MochadConnection({ host: '127.0.0.1', port, timings: TIMINGS });
  t.after(async () => {
    connection.stop();
    await mochad.stop().catch(() => {});
  });
  let downs = 0;
  connection.on('down', () => {
    downs += 1;
  });
  // mochad answers once asked: the status dump, as the hub does.
  connection.on('open', () => connection.send(['st']));
  connection.start();
  await assert.rejects(connection.send(['st']), /not connected/);
  await until(() => downs >= 3);
  assert.ok(connection.attempt >= 3);
  await mochad.restart();
  await connection.waitUp(2000);
  assert.equal(connection.attempt, 0);
  assert.deepEqual(mochad.received, ['st']);
});

test('stop: no more attempts', async () => {
  const connection = new MochadConnection({ host: '127.0.0.1', port: 9, timings: TIMINGS });
  connection.start();
  connection.stop();
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(connection.socket, null);
  assert.equal(connection.retryTimer, null);
});

test('a port that accepts but never answers: closed after the delay, retried', async (t) => {
  const net = await import('node:net');
  const sockets = [];
  const server = net.createServer((socket) => sockets.push(socket)); // never answers
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const connection = new MochadConnection({
    host: '127.0.0.1',
    port: server.address().port,
    timings: { ...TIMINGS, connectTimeout: 100 },
  });
  t.after(async () => {
    connection.stop();
    sockets.forEach((socket) => socket.destroy());
    await new Promise((resolve) => server.close(resolve));
  });
  const downs = [];
  connection.on('down', (error) => downs.push(error.message));
  connection.on('open', () => connection.send(['st']));
  connection.start();
  await until(() => downs.length >= 2, 3000);
  assert.match(downs[0], /did not answer/);
  assert.equal(connection.ready, false);
  // "Test the connection" on an open but silent socket opens a new one.
  await until(() => connection.connected);
  const before = sockets.length;
  connection.retryNow();
  await until(() => sockets.length > before);
});
