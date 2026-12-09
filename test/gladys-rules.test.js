// -----------------------------------------------------------------------------
// Conformity with the Gladys core, on every device the integration publishes
// from realistic inputs: every module type on both media, and the security
// devices and transmitters heard in a real mochad session
// (test/fixtures/mochad-session.txt), in every feature-name language.
//
// The table (test/fixtures/gladys-feature-table.json) is extracted from the
// core code: a category/type couple missing there shows as "undefined" or
// without icon in Gladys, a poll frequency outside its list is a 400 on
// discovery, a feature without min/max is a 422 on "Add to Gladys".
// Do not loosen this test to make it pass: fix the integration.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { LANGUAGES } from '../src/config.js';
import { createWorld, flush } from './helpers/world.js';

const table = JSON.parse(
  await readFile(new URL('./fixtures/gladys-feature-table.json', import.meta.url), 'utf8'),
);

function checkDevice(device, where) {
  // should_poll: true if and only if poll_frequency is provided, in ms.
  if (device.poll_frequency === undefined) {
    assert.notEqual(device.should_poll, true, `${where}: should_poll without poll_frequency`);
  } else {
    assert.equal(device.should_poll, true, `${where}: poll_frequency without should_poll`);
    assert.ok(
      table.poll_frequencies_ms.includes(device.poll_frequency),
      `${where}: poll_frequency ${device.poll_frequency} is not one of ${table.poll_frequencies_ms}`,
    );
  }
  assert.ok(device.features.length > 0, `${where}: no feature`);
  const externalIds = new Set();
  const names = new Set();
  for (const feature of device.features) {
    const at = `${where} / ${feature.name}`;
    const pair = table.pairs[`${feature.category}/${feature.type}`];
    assert.ok(pair, `${at}: ${feature.category}/${feature.type} is not a couple Gladys knows`);
    assert.ok(pair.label_en && pair.label_fr && pair.icon, `${at}: couple without label or icon`);
    assert.equal(typeof feature.min, 'number', `${at}: min must be a number`);
    assert.equal(typeof feature.max, 'number', `${at}: max must be a number`);
    assert.ok(
      Number.isFinite(feature.min) && Number.isFinite(feature.max),
      `${at}: finite min/max`,
    );
    assert.ok(feature.min <= feature.max, `${at}: min > max`);
    assert.equal(typeof feature.read_only, 'boolean', `${at}: read_only must be a boolean`);
    assert.equal(typeof feature.has_feedback, 'boolean', `${at}: has_feedback must be a boolean`);
    if (feature.unit !== undefined) {
      assert.ok(table.units.includes(feature.unit), `${at}: unknown unit ${feature.unit}`);
    }
    assert.ok(!externalIds.has(feature.external_id), `${at}: duplicate external_id`);
    externalIds.add(feature.external_id);
    assert.ok(!names.has(feature.name), `${at}: duplicate feature name on the device`);
    names.add(feature.name);
  }
}

const session = (await readFile(new URL('./fixtures/mochad-session.txt', import.meta.url), 'utf8'))
  .split('\n')
  .filter((line) => line.includes(' Rx '));

for (const language of LANGUAGES) {
  test(`every published device follows the Gladys rules (${language} names)`, async (t) => {
    const world = await createWorld({
      config: {
        language,
        modules: 'A1 light, A2 switch, B3 xdim, C1 switch rf, C2 light rf, D5 motion, P16 light',
      },
    });
    t.after(() => world.stop());
    for (const line of session) {
      world.mochad.inject(line.replace(/^\S+ \S+ /, ''));
    }
    world.mochad.inject('Rx RFSEC Addr: 0x2A Func: Motion_alert_SP554A');
    world.mochad.inject('Rx RFSEC Addr: 5D:01:80 Func: Contact_alert_max_tamper_DS12A');
    await flush(world);
    const devices = world.fake.discoveredDevices;
    assert.equal(devices.length, 14, devices.map((d) => d.name).join(', '));
    const kinds = devices.map((d) => d.external_id.split(':').at(-2));
    for (const kind of ['module', 'rfsec', 'rfsec8', 'transmitter']) {
      assert.ok(kinds.includes(kind), kind);
    }
    for (const device of devices) {
      checkDevice(device, device.name);
    }
    assert.equal(new Set(devices.map((d) => d.external_id)).size, devices.length);
    assert.equal(new Set(devices.map((d) => d.name)).size, devices.length, 'distinct names');
  });
}
