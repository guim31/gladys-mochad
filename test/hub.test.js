// -----------------------------------------------------------------------------
// The integration against a fake mochad on the loopback interface: commands
// sent, states read back from mochad's own lines, the X10 selection rules,
// security devices and transmitters discovered on reception, reconnection.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OPENING } from '../src/devices.js';
import { captureLogs } from './helpers/logs.js';
import {
  byId,
  create,
  createWorld,
  events,
  featureOf,
  flush,
  state,
  until,
} from './helpers/world.js';

const lamp = (world) => byId(world, ':module:a1');
const appliance = (world) => byId(world, ':module:a2');
const xdim = (world) => byId(world, ':module:b3');

test('the declared modules are published, nothing polled', async (t) => {
  const world = await createWorld();
  t.after(() => world.stop());
  assert.deepEqual(
    world.fake.discoveredDevices.map((d) => [
      d.name,
      d.features.map((f) => f.external_id.split(':').pop()),
    ]),
    [
      ['Lampe X10 A1', ['light', 'brightness']],
      ['Module X10 A2', ['switch']],
      ['Lampe X10 B3', ['light', 'brightness']],
      ['Module X10 C1', ['switch']],
      ['Lampe X10 C2', ['light']],
      ['Détecteur de mouvement X10 D5', ['motion']],
    ],
  );
  for (const device of world.fake.discoveredDevices) {
    assert.equal(device.should_poll, false);
    assert.equal(device.poll_frequency, undefined);
  }
  assert.deepEqual(world.mochad.received, ['st']);
});

test('on/off: the command is sent, the state comes from the echo of mochad', async (t) => {
  const world = await createWorld();
  t.after(() => world.stop());
  const device = await create(world, appliance(world));
  const ack = await world.fake.setValue(device, featureOf(device, 'switch'), 1);
  assert.equal(ack.success, true);
  await flush(world);
  assert.deepEqual(world.mochad.received.slice(1), ['pl a2 on']);
  assert.equal(state(world, device, 'switch'), 1);
  await world.fake.setValue(device, featureOf(device, 'switch'), 0);
  await flush(world);
  assert.equal(state(world, device, 'switch'), 0);
  assert.equal(world.mochad.state.get('A2'), '0');
});

test('a standard lamp: on, then relative dim and bright steps toward the target', async (t) => {
  const world = await createWorld();
  t.after(() => world.stop());
  const device = await create(world, lamp(world));
  await world.fake.setValue(device, featureOf(device, 'brightness'), 40);
  await flush(world);
  assert.deepEqual(world.mochad.received.slice(1), ['pl a1 on', 'pl a1 dim 13']);
  assert.equal(state(world, device, 'light'), 1);
  assert.equal(state(world, device, 'brightness'), 41);
  await world.fake.setValue(device, featureOf(device, 'brightness'), 80);
  await flush(world);
  assert.equal(world.mochad.received.at(-1), 'pl a1 bright 9');
  assert.equal(state(world, device, 'brightness'), 82);
  await world.fake.setValue(device, featureOf(device, 'brightness'), 0);
  await flush(world);
  assert.equal(world.mochad.received.at(-1), 'pl a1 off');
  assert.equal(state(world, device, 'light'), 0);
  // Switched on again: an X10 lamp module comes back at full brightness.
  await world.fake.setValue(device, featureOf(device, 'light'), 1);
  await flush(world);
  assert.equal(state(world, device, 'brightness'), 100);
});

test('an extended-dim lamp: absolute level 0..63, read back from the echo', async (t) => {
  const world = await createWorld();
  t.after(() => world.stop());
  const device = await create(world, xdim(world));
  await world.fake.setValue(device, featureOf(device, 'brightness'), 50);
  await flush(world);
  assert.deepEqual(world.mochad.received.slice(1), ['pl b3 xdim 32']);
  assert.equal(state(world, device, 'light'), 1);
  assert.equal(state(world, device, 'brightness'), 51);
  await world.fake.setValue(device, featureOf(device, 'brightness'), 1);
  await flush(world);
  assert.equal(world.mochad.received.at(-1), 'pl b3 xdim 1', 'never 0, which is off');
});

test('a radio module: rf commands, no brightness', async (t) => {
  const world = await createWorld();
  t.after(() => world.stop());
  const device = await create(world, byId(world, ':module:c2'));
  await world.fake.setValue(device, featureOf(device, 'light'), 1);
  await flush(world);
  assert.deepEqual(world.mochad.received.slice(1), ['rf c2 on']);
  assert.equal(state(world, device, 'light'), 1);
});

test('the X10 selection: several addresses, then one function for all of them', async (t) => {
  const world = await createWorld();
  t.after(() => world.stop());
  await create(world, lamp(world));
  await create(world, appliance(world));
  world.mochad.inject('Rx PL HouseUnit: A1');
  world.mochad.inject('Rx PL HouseUnit: A2');
  world.mochad.inject('Rx PL House: A Func: On');
  await flush(world);
  assert.equal(state(world, lamp(world), 'light'), 1);
  assert.equal(state(world, appliance(world), 'switch'), 1);
  // A new address after a function starts a new selection.
  world.mochad.inject('Rx PL HouseUnit: A2');
  world.mochad.inject('Rx PL House: A Func: Off');
  await flush(world);
  assert.equal(state(world, lamp(world), 'light'), 1);
  assert.equal(state(world, appliance(world), 'switch'), 0);
  assert.deepEqual(
    events(world, 'x10_command_received').map((e) => `${e.address} ${e.function} ${e.source}`),
    ['A1 on pl', 'A2 on pl', 'A2 off pl'],
  );
});

test('house-wide commands: all lights off spares appliances, all units off does not', async (t) => {
  const world = await createWorld();
  t.after(() => world.stop());
  await create(world, lamp(world));
  await create(world, appliance(world));
  world.mochad.inject('Rx PL HouseUnit: A1');
  world.mochad.inject('Rx PL HouseUnit: A2');
  world.mochad.inject('Rx PL House: A Func: On');
  world.mochad.inject('Rx PL House: A Func: All lights off');
  await flush(world);
  assert.equal(state(world, lamp(world), 'light'), 0);
  assert.equal(state(world, appliance(world), 'switch'), 1);
  world.mochad.inject('Rx PL House: A Func: All units off');
  await flush(world);
  assert.equal(state(world, appliance(world), 'switch'), 0);
  assert.deepEqual(events(world, 'x10_command_received').at(-1), {
    address: 'A',
    house: 'A',
    unit: '',
    function: 'all_units_off',
    source: 'pl',
  });
});

test('a remote dims a lamp through the repeater: counted once', async (t) => {
  const world = await createWorld();
  t.after(() => world.stop());
  const device = await create(world, lamp(world));
  // The fake mochad copies both on the power line, as the real one does.
  world.mochad.inject('Rx RF HouseUnit: A1 Func: On');
  world.mochad.inject('Rx RF House: A Func: Dim');
  await flush(world);
  assert.equal(state(world, device, 'light'), 1);
  assert.equal(state(world, device, 'brightness'), 95);
});

test('a Hawkeye motion sensor on standard codes', async (t) => {
  const world = await createWorld();
  t.after(() => world.stop());
  const device = await create(world, byId(world, ':module:d5'));
  world.mochad.inject('Rx RF HouseUnit: D5 Func: On');
  await flush(world);
  assert.equal(state(world, device, 'motion'), 1);
  world.clock.advance(60000);
  world.mochad.inject('Rx RF HouseUnit: D5 Func: Off');
  await flush(world);
  assert.equal(state(world, device, 'motion'), 0);
});

test('a transmitter on an undeclared address: discovered, every press published', async (t) => {
  const world = await createWorld();
  t.after(() => world.stop());
  world.mochad.inject('Rx RF HouseUnit: E5 Func: On');
  world.mochad.inject('Rx RF HouseUnit: E5 Func: On'); // the same frame, repeated
  await flush(world);
  const remote = byId(world, ':transmitter:e5');
  assert.equal(remote.name, 'Télécommande X10 E5');
  await create(world, remote);
  const id = featureOf(remote, 'button').external_id;
  const presses = () => world.fake.states.filter((s) => s.device_feature_external_id === id);
  world.clock.advance(5000);
  world.mochad.inject('Rx RF HouseUnit: E5 Func: On');
  await flush(world);
  world.clock.advance(5000);
  world.mochad.inject('Rx RF HouseUnit: E5 Func: On');
  world.mochad.inject('Rx RF House: E Func: Bright');
  await flush(world);
  assert.deepEqual(
    presses().map((s) => s.state),
    [7, 7, 7, 10],
  );
  assert.equal(events(world, 'x10_command_received').length, 4);
  // What mochad sends for another program is not a transmitter.
  world.mochad.inject('Tx PL HouseUnit: F1');
  world.mochad.inject('Tx PL House: F Func: On');
  await flush(world);
  assert.equal(byId(world, ':transmitter:f1'), undefined);
});

test('a door sensor: discovered on its first frame, 0 = open, battery and tamper', async (t) => {
  const world = await createWorld();
  t.after(() => world.stop());
  world.mochad.inject('Rx RFSEC Addr: 4F:A2:80 Func: Contact_alert_min_DS10A');
  await flush(world);
  const door = byId(world, ':rfsec:4fa280');
  assert.equal(door.name, "Détecteur d'ouverture X10 4F:A2:80");
  await create(world, door);
  assert.equal(state(world, door, 'opening'), OPENING.OPEN);
  assert.equal(state(world, door, 'battery'), 0);
  world.mochad.inject('Rx RFSEC Addr: 4F:A2:80 Func: Contact_normal_max_tamper_DS12A');
  world.mochad.inject('Rx RFSEC Addr: 4F:A2:80 Func: Contact_normal_min_low_DS10A');
  await flush(world);
  assert.equal(state(world, door, 'opening'), OPENING.CLOSED);
  assert.equal(state(world, door, 'battery'), 1);
  assert.deepEqual(
    world.fake.states
      .filter((s) => s.device_feature_external_id === featureOf(door, 'tamper').external_id)
      .map((s) => s.state),
    [0, 0, 1, 0],
    'published on discovery, again on creation, then the changes',
  );
});

test('a motion sensor and a security remote; the remote fires its trigger once per press', async (t) => {
  const world = await createWorld();
  t.after(() => world.stop());
  for (let i = 0; i < 4; i += 1) {
    world.mochad.inject('Rx RFSEC Addr: C6:1B:00 Func: Motion_alert_MS10A');
    world.mochad.inject('Rx RFSEC Addr: 0x11 Func: Lights_Off_SH624');
  }
  await flush(world);
  const motion = await create(world, byId(world, ':rfsec:c61b00'));
  const remote = await create(world, byId(world, ':rfsec8:11'));
  assert.equal(state(world, motion, 'motion'), 1);
  assert.equal(state(world, remote, 'key'), 'Lumières éteintes');
  assert.deepEqual(events(world, 'security_remote_pressed'), [
    {
      device: remote.external_id,
      device_name: 'Télécommande de sécurité X10 0x11',
      key: 'lights_off',
    },
  ]);
  world.clock.advance(60000);
  world.mochad.inject('Rx RFSEC Addr: C6:1B:00 Func: Motion_normal_MS10A');
  await flush(world);
  assert.equal(state(world, motion, 'motion'), 0);
});

test('mochad status dump at connection: module states and the sensors it knows', async (t) => {
  const world = await createWorld({ connect: false });
  t.after(() => world.stop());
  world.mochad.inject('Rx PL HouseUnit: A2');
  world.mochad.inject('Rx PL House: A Func: On');
  world.mochad.inject('Rx RFSEC Addr: 4F:A2:80 Func: Contact_alert_min_DS10A');
  world.mochad.inject('Rx RFSEC Addr: C6:1B:00 Func: Motion_alert_MS10A');
  await world.gladys.connect();
  await world.app.ready;
  await until(() => byId(world, ':rfsec:c61b00'));
  await flush(world);
  assert.equal(world.hub.states.get(featureOf(appliance(world), 'switch').external_id), 1);
  const door = byId(world, ':rfsec:4fa280');
  assert.equal(world.hub.states.get(featureOf(door, 'opening').external_id), OPENING.OPEN);
  // An old "alert" in the dump is not motion now.
  const motion = byId(world, ':rfsec:c61b00');
  assert.equal(world.hub.states.has(featureOf(motion, 'motion').external_id), false);
  assert.equal(events(world, 'x10_command_received').length, 0, 'the dump fires nothing');
});

test('every state is published again when a device is added, with a widget refresh', async (t) => {
  const world = await createWorld();
  t.after(() => world.stop());
  world.mochad.inject('Rx PL HouseUnit: A2');
  world.mochad.inject('Rx PL House: A Func: On');
  await flush(world);
  const before = world.fake.widgetRefreshes.length;
  const device = await create(world, appliance(world));
  assert.equal(state(world, device, 'switch'), 1);
  assert.ok(world.fake.widgetRefreshes.length > before);
});

test('security devices and transmitters already added come back after a restart', async (t) => {
  const first = await createWorld();
  first.mochad.inject('Rx RFSEC Addr: 4F:A2:80 Func: Contact_alert_min_DS10A');
  first.mochad.inject('Rx RF HouseUnit: E5 Func: On');
  await flush(first);
  const created = [byId(first, ':rfsec:4fa280'), byId(first, ':transmitter:e5')];
  await first.stop();
  const world = await createWorld({ devices: created });
  t.after(() => world.stop());
  assert.ok(byId(world, ':rfsec:4fa280'));
  assert.ok(byId(world, ':transmitter:e5'));
});

test('mochad stops and comes back: status, one log line each way, states resent', async (t) => {
  const logs = captureLogs(t);
  const world = await createWorld();
  t.after(() => world.stop());
  await world.mochad.stop();
  await until(() => world.fake.connectionStatus.connected === false);
  assert.match(world.fake.connectionStatus.message.fr, /ne répond pas.*127\.0\.0\.1:\d+/);
  // A few failed attempts: still one line.
  await new Promise((resolve) => setTimeout(resolve, 200));
  await world.mochad.restart();
  await until(() => world.hub.connected);
  await until(() => world.fake.connectionStatus.connected === true);
  const lines = logs.filter((line) => /unreachable|restored/.test(line));
  assert.equal(lines.length, 2, lines.join('\n'));
  assert.match(lines[0], /^\[WARN\]/);
  assert.match(lines[1], /^\[INFO\].*restored/);
  // A command during the outage is refused, in red.
  await world.mochad.stop();
  await until(() => !world.hub.connected);
  const device = appliance(world);
  const ack = await world.fake.setValue(device, featureOf(device, 'switch'), 1);
  assert.equal(ack.success, false);
});

test('a normal cycle writes nothing at the info level', async (t) => {
  const world = await createWorld();
  t.after(() => world.stop());
  const logs = captureLogs(t);
  world.mochad.inject('Rx PL HouseUnit: A1');
  world.mochad.inject('Rx PL House: A Func: On');
  world.mochad.inject('Rx RFSEC Addr: 4F:A2:80 Func: Contact_alert_min_DS10A');
  world.clock.advance(10000);
  world.mochad.inject('Rx RFSEC Addr: 4F:A2:80 Func: Contact_normal_min_DS10A');
  await flush(world);
  await world.hub.publishAll();
  assert.deepEqual(
    logs.filter((line) => !line.includes('New X10 security device')),
    [],
  );
});

test('no host: a clear status, no connection attempt', async (t) => {
  const world = await createWorld({ config: { host: '' } });
  t.after(() => world.stop());
  assert.equal(world.fake.connectionStatus.connected, false);
  assert.match(world.fake.connectionStatus.message.en, /Enter the address/);
  assert.equal(world.mochad.clients, 0);
});

test('a configuration change: new modules read from mochad, a new address reconnects', async (t) => {
  const world = await createWorld({ config: { modules: 'A1 light' } });
  t.after(() => world.stop());
  assert.equal(world.fake.discoveredDevices.length, 1);
  await world.fake.configUpdated({ ...world.gladys.config, modules: 'A1 light, A2' });
  await flush(world);
  assert.equal(world.fake.discoveredDevices.length, 2);
  assert.deepEqual(world.mochad.received, ['st', 'st']);
});

test("mochad's coarser record never overwrites a state already known", async (t) => {
  const world = await createWorld();
  t.after(() => world.stop());
  const device = await create(world, appliance(world));
  world.mochad.inject('Rx PL HouseUnit: A2');
  world.mochad.inject('Rx PL House: A Func: On');
  // mochad switches the appliances off too on "All lights off".
  world.mochad.inject('Rx PL House: A Func: All lights off');
  await flush(world);
  assert.equal(world.mochad.state.get('A2'), '0');
  assert.equal(state(world, device, 'switch'), 1);
  await world.hub.scan();
  await flush(world);
  assert.equal(state(world, device, 'switch'), 1);
});

test('a status answer is a state, not a command; RF and PL copies fire once', async (t) => {
  const world = await createWorld();
  t.after(() => world.stop());
  const device = await create(world, appliance(world));
  world.mochad.inject('Rx PL HouseUnit: A2');
  world.mochad.inject('Rx PL House: A Func: Status on');
  world.mochad.inject('Rx PL HouseUnit: F3');
  world.mochad.inject('Rx PL House: F Func: Status off');
  await flush(world);
  assert.equal(state(world, device, 'switch'), 1);
  assert.equal(events(world, 'x10_command_received').length, 0);
  assert.equal(byId(world, ':transmitter:f3'), undefined);
  // A remote heard by radio and by a transceiver on the power line.
  world.mochad.inject('Rx RF HouseUnit: G4 Func: On');
  world.mochad.inject('Rx PL HouseUnit: G4');
  world.mochad.inject('Rx PL House: G Func: On');
  await flush(world);
  assert.equal(events(world, 'x10_command_received').length, 1);
});

test('a port that accepts then closes at once: backs off, one line, one status', async (t) => {
  const net = await import('node:net');
  const server = net.createServer((socket) => socket.destroy());
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const logs = captureLogs(t);
  const world = await createWorld({ mochad: false, config: { port: server.address().port } });
  t.after(() => world.stop());
  await new Promise((resolve) => setTimeout(resolve, 400));
  assert.ok(world.hub.connection.attempt >= 3, 'the delay keeps growing');
  assert.ok(world.hub.connection.attempt <= 8, `${world.hub.connection.attempt} attempts`);
  assert.equal(logs.filter((line) => /mochad/.test(line)).length, 1, logs.join('\n'));
  const statuses = world.fake.requests.filter((r) => r.path.includes('status'));
  assert.ok(statuses.length <= 1, `${statuses.length} statuses`);
});

test('states are re-sent before Gladys finds them old (heartbeat under 12 h)', async (t) => {
  const world = await createWorld();
  t.after(() => world.stop());
  const calls = [];
  t.mock.method(world.gladys, 'publishChangedStates', async (states, options) => {
    calls.push(options);
    return { success: true, count: 0 };
  });
  world.mochad.inject('Rx PL HouseUnit: A2');
  world.mochad.inject('Rx PL House: A Func: On');
  await flush(world);
  await world.hub.publishAll();
  assert.ok(calls.length >= 2);
  for (const options of calls) {
    assert.ok(options.heartbeat > 0 && options.heartbeat <= 12 * 3600 * 1000);
  }
});
