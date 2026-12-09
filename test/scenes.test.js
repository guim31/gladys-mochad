// -----------------------------------------------------------------------------
// The configuration action and the scene action: a success resolves (green in
// Gladys), every failure throws its four-language message (red).
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, flush, until } from './helpers/world.js';

const failure = (ack, pattern) => {
  assert.equal(ack.success, false);
  assert.match(ack.error.fr, pattern);
  for (const lang of ['en', 'de', 'es']) {
    assert.ok(ack.error[lang], lang);
  }
};

test('send_command: on, steps, extended dim, a whole house code', async (t) => {
  const world = await createWorld();
  t.after(() => world.stop());
  const send = (fields) => world.fake.sceneAction('send_command', fields);
  assert.equal((await send({ address: 'e7', command: 'on' })).success, true);
  assert.equal((await send({ address: 'E7', command: 'dim', steps: 5 })).success, true);
  assert.equal((await send({ address: 'E7', command: 'bright' })).success, true);
  assert.equal((await send({ address: 'E7', command: 'xdim', brightness: '50' })).success, true);
  assert.equal((await send({ address: 'E', command: 'all_lights_off' })).success, true);
  assert.equal((await send({ address: 'E7', command: 'off', protocol: 'rf' })).success, true);
  await flush(world);
  assert.deepEqual(world.mochad.received.slice(1), [
    'pl e7 on',
    'pl e7 dim 5',
    'pl e7 bright 1',
    'pl e7 xdim 32',
    'pl e all_lights_off',
    'rf e7 off',
  ]);
});

test('send_command: the failures are red, with the reason', async (t) => {
  const world = await createWorld();
  t.after(() => world.stop());
  const send = (fields) => world.fake.sceneAction('send_command', fields);
  failure(await send({ address: 'Q3', command: 'on' }), /n'est pas une adresse X10/);
  failure(await send({ address: 'A', command: 'on' }), /adresse d'un module/);
  failure(await send({ address: 'A1', command: 'xdim', protocol: 'rf' }), /Par radio/);
  failure(await send({ address: 'A', command: 'all_units_off', protocol: 'rf' }), /Par radio/);
  await world.mochad.stop();
  await flush(world);
  failure(await send({ address: 'A1', command: 'on' }), /ne répond pas/);
});

test('test_connection: counts, and the Discover tab is filled', async (t) => {
  const world = await createWorld();
  t.after(() => world.stop());
  world.mochad.inject('Rx RFSEC Addr: 4F:A2:80 Func: Contact_alert_min_DS10A');
  await flush(world);
  const ack = await world.fake.action('test_connection', {});
  assert.equal(ack.success, true, JSON.stringify(ack.error));
  assert.match(
    ack.data.message.fr,
    /^Connecté à mochad \(127\.0\.0\.1:\d+\)\. 6 module\(s\) déclaré\(s\), 1 appareil/,
  );
  assert.equal(ack.data.message.en.startsWith('Connected to mochad'), true);
});

test('test_connection: no host, mochad down, modules not understood', async (t) => {
  const none = await createWorld({ config: { host: '' } });
  t.after(() => none.stop());
  failure(await none.fake.action('test_connection', {}), /Saisissez l'adresse/);

  const down = await createWorld({ mochad: false, config: { port: 9 } });
  t.after(() => down.stop());
  failure(
    await down.fake.action('test_connection', {}),
    /ne répond pas à l'adresse 127\.0\.0\.1:9/,
  );

  const typo = await createWorld({ config: { modules: 'A1 light, A2 lamp' } });
  t.after(() => typo.stop());
  failure(await typo.fake.action('test_connection', {}), /A2 lamp/);
});

test('test_connection on a mochad that accepts but never answers: red, and a new socket tried', async (t) => {
  const net = await import('node:net');
  let accepted = 0;
  const sockets = [];
  const server = net.createServer((socket) => {
    accepted += 1;
    sockets.push(socket);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    sockets.forEach((socket) => socket.destroy());
    await new Promise((resolve) => server.close(resolve));
  });
  const world = await createWorld({ mochad: false, config: { port: server.address().port } });
  t.after(() => world.stop());
  await until(() => accepted === 1);
  failure(await world.fake.action('test_connection', {}), /ne répond pas/);
  assert.ok(accepted >= 2, 'a new socket was tried');
  await until(() => world.fake.connectionStatus?.connected === false, 3000);
});
