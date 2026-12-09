// -----------------------------------------------------------------------------
// The `x10` widget: valid for the core (budget, references), the right
// devices, readable rows, buttons that work and can be hidden.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { byId, create, createWorld, flush } from './helpers/world.js';

const get = async (world, settings = {}, language = 'en') => {
  const ack = await world.fake.widgetGet('x10', { settings, language });
  assert.equal(ack.success, true, ack.error);
  validateWidgetContent(ack.data.content);
  assert.ok(ack.data.content.components.length <= 8);
  return ack.data.content;
};

test('every device when none is added: tiles, rows, one button per lamp house code', async (t) => {
  const world = await createWorld();
  t.after(() => world.stop());
  world.mochad.inject('Rx PL HouseUnit: A1');
  world.mochad.inject('Rx PL House: A Func: On');
  world.mochad.inject('Rx PL House: A Func: Dim(10)');
  world.mochad.inject('Rx RFSEC Addr: 4F:A2:80 Func: Contact_alert_min_low_DS10A');
  world.mochad.inject('Rx RF HouseUnit: E5 Func: Off');
  await flush(world);
  const content = await get(world);
  const [online, on, status, ...buttons] = content.components;
  assert.equal(online.value, 'Online');
  assert.equal(on.value, '1 / 5');
  assert.deepEqual(
    status.items.map((row) => [row.label, row.value]),
    [
      ['Lampe X10 A1', 'On · 55 %'],
      ['Module X10 A2', 'Unknown'],
      ['Lampe X10 B3', 'Unknown'],
      ['Module X10 C1', 'Unknown'],
      ['Lampe X10 C2', 'Unknown'],
      ['Détecteur de mouvement X10 D5', 'Unknown'],
      ["Détecteur d'ouverture X10 4F:A2:80", 'Open · battery low'],
      ['Télécommande X10 E5', 'Off'],
    ],
  );
  assert.deepEqual(
    buttons.map((b) => [b.label, b.action.key, b.action.params.house]),
    [
      ['All lights off A', 'all_lights_off_1', 'A'],
      ['All lights off B', 'all_lights_off_2', 'B'],
      ['All lights off C', 'all_lights_off_3', 'C'],
    ],
  );
  const ack = await world.fake.widgetAction('x10', 'all_lights_off_2', { house: 'B' });
  assert.equal(ack.success, true);
  await flush(world);
  assert.equal(world.mochad.received.at(-1), 'pl b all_lights_off');
});

test('the added devices or the chosen ones, the name given in Gladys, buttons hidden', async (t) => {
  const world = await createWorld();
  t.after(() => world.stop());
  const device = byId(world, ':module:a2');
  await create(world, { ...device, name: 'Cafetière' });
  const added = await get(world, { hide_buttons: true }, 'fr');
  assert.deepEqual(
    added.components.at(-1).items.map((row) => [row.label, row.value]),
    [['Cafetière', 'Inconnu']],
  );
  const chosen = await get(world, { devices: [byId(world, ':module:b3').external_id] });
  const rows = chosen.components.find((c) => c.type === 'status').items;
  assert.deepEqual(
    rows.map((row) => row.label),
    ['Lampe X10 B3'],
  );
});

test('mochad offline: said, no button', async (t) => {
  const world = await createWorld();
  t.after(() => world.stop());
  await world.mochad.stop();
  await flush(world);
  const content = await get(world, {}, 'de');
  assert.equal(content.components[0].value, 'Offline');
  assert.ok(content.components.some((c) => c.type === 'text'));
  assert.ok(!content.components.some((c) => c.type === 'button'));
  const ack = await world.fake.widgetAction('x10', 'all_lights_off_1', { house: 'A' });
  assert.equal(ack.success, false);
});
