// -----------------------------------------------------------------------------
// The mochad text protocol: every line format of mochad's decoder, and the
// commands sent to it.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  createLineParser,
  houseCommand,
  onOffCommand,
  parseSecurityFunction,
  stepCommand,
  xdimCommand,
} from '../src/protocol.js';

const session = (await readFile(new URL('./fixtures/mochad-session.txt', import.meta.url), 'utf8'))
  .split('\n')
  .filter(Boolean);

test('every line of a real session is read, noise ignored', () => {
  const parse = createLineParser();
  const events = session.map(parse);
  assert.deepEqual(events[0], {
    kind: 'unit-function',
    received: true,
    medium: 'rf',
    house: 'C',
    unit: 3,
    func: 'off',
  });
  assert.deepEqual(events[1], {
    kind: 'address',
    received: false,
    medium: 'pl',
    house: 'C',
    unit: 3,
  });
  assert.deepEqual(events[2], {
    kind: 'house-function',
    received: false,
    medium: 'pl',
    house: 'C',
    func: 'off',
    steps: 1,
  });
  assert.deepEqual(events[6], {
    kind: 'security',
    received: true,
    address: '11',
    eightBit: true,
    sensor: 'remote',
    key: 'lights_off',
    model: 'SH624',
  });
  assert.deepEqual(events[8], {
    kind: 'security',
    received: true,
    address: 'C61B00',
    eightBit: false,
    sensor: 'motion',
    alert: true,
    low: false,
    model: 'MS10A',
  });
  assert.equal(events[13], null, 'raw data dump');
  assert.equal(events[16].func, 'dim');
  assert.equal(events[16].medium, 'rf');
  assert.deepEqual(events[17], {
    kind: 'xdim',
    received: false,
    medium: 'pl',
    house: 'B',
    unit: 3,
    level: 40,
  });
  assert.equal(events[18].alert, true);
  assert.equal(events[19].low, true);
  assert.equal(events[20].key, 'arm_away');
  assert.equal(events[21], null);
  assert.equal(events[22], null);
});

test('PL dim and bright carry their step count, status answers count as on/off', () => {
  const parse = createLineParser();
  assert.equal(parse('Tx PL House: A Func: Dim(15)').steps, 15);
  assert.equal(parse('Rx PL House: P Func: Bright(3)').func, 'bright');
  assert.equal(parse('Rx PL House: A Func: Status on').func, 'on');
  assert.equal(parse('Rx PL House: A Func: All lights off').func, 'all_lights_off');
  assert.equal(parse('Rx PL House: A Func: Hail request'), null);
  assert.equal(parse('Rx PL HouseUnit: Q1'), null);
  assert.equal(parse('Rx PL HouseUnit: A17'), null);
  assert.equal(parse('Rx PL HouseUnit: A16').unit, 16);
  // Another extended code than the preset dim.
  assert.equal(
    parse('Rx PL HouseUnit: A1 Func: Ext code 1, data, control Data: 01 Command: 37'),
    null,
  );
});

test('every security function name of mochad is understood', () => {
  const names = {
    Motion_alert_MS10A: { sensor: 'motion', alert: true, low: false },
    Motion_normal_low_MS10A: { sensor: 'motion', alert: false, low: true },
    Motion_alert_Home_Away_SP554A: { sensor: 'motion', alert: true, low: false },
    Contact_alert_max_tamper_DS12A: { sensor: 'contact', alert: true, tamper: true, low: false },
    Contact_normal_min_low_DS10A: { sensor: 'contact', alert: false, tamper: false, low: true },
    Arm_Home_min_SH624: { sensor: 'remote', key: 'arm_home' },
    Arm_Away_max_SH624: { sensor: 'remote', key: 'arm_away' },
    Disarm_KR10A: { sensor: 'remote', key: 'disarm' },
    Lights_On_KR10A: { sensor: 'remote', key: 'lights_on' },
    Panic_KR15A: { sensor: 'remote', key: 'panic' },
  };
  for (const [name, expected] of Object.entries(names)) {
    const meaning = parseSecurityFunction(name);
    for (const [key, value] of Object.entries(expected)) {
      assert.equal(meaning[key], value, `${name}.${key}`);
    }
  }
  // mochad prints "(null)" for a code it does not know.
  assert.equal(parseSecurityFunction('(null)'), null);
});

test('the status dump: module states and security sensors, not the selection', () => {
  const parse = createLineParser();
  const lines = [
    '12/08 08:00:00 Device selected',
    '12/08 08:00:00 House A: 1,2',
    '12/08 08:00:00 Device status',
    '12/08 08:00:00 House A: 1=1,2=0,5=1',
    '12/08 08:00:00 Security sensor status',
    '12/08 08:00:00 Sensor addr: C61B00 Last: 132:05 Motion_normal_MS10A ',
    '12/08 08:00:00 Sensor addr: 000011 Last: 00:12 Disarm_SH624 ',
    '12/08 08:00:00 End status',
  ];
  const events = lines.map(parse).filter(Boolean);
  assert.deepEqual(events, [
    {
      kind: 'status-house',
      house: 'A',
      units: [
        { unit: 1, on: true },
        { unit: 2, on: false },
        { unit: 5, on: true },
      ],
    },
    {
      kind: 'status-sensor',
      address: 'C61B00',
      eightBit: false,
      sensor: 'motion',
      alert: false,
      low: false,
      model: 'MS10A',
    },
    {
      kind: 'status-sensor',
      address: '11',
      eightBit: true,
      sensor: 'remote',
      key: 'disarm',
      model: 'SH624',
    },
    { kind: 'status-end' },
  ]);
});

test('commands in the syntax of mochad', () => {
  assert.equal(onOffCommand('pl', 'A', 1, true), 'pl a1 on');
  assert.equal(onOffCommand('rf', 'P', 16, false), 'rf p16 off');
  assert.equal(stepCommand('pl', 'B', 3, 'dim', 40), 'pl b3 dim 31');
  assert.equal(stepCommand('pl', 'B', 3, 'bright', 0), 'pl b3 bright 1');
  assert.equal(stepCommand('rf', 'B', 3, 'dim', 12), 'rf b3 dim');
  assert.equal(xdimCommand('B', 3, 70), 'pl b3 xdim 63');
  assert.equal(xdimCommand('B', 3, 31.6), 'pl b3 xdim 32');
  assert.equal(houseCommand('C', 'all_lights_off'), 'pl c all_lights_off');
});
