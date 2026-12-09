// -----------------------------------------------------------------------------
// Consistency checks between `gladys-assistant-integration.json` and the code.
// The manifest is validated by the store indexer, but nothing there can know
// which handlers the code actually registers — these tests keep both in sync.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DEFAULT_CONFIG, LANGUAGES } from '../src/config.js';
import { SECURITY_KEYS } from '../src/devices.js';
import { COMMANDS, HOUSES, TRIGGERS, WIDGET_KEY } from '../src/hub.js';
import { SCENE_ACTIONS } from '../src/scenes.js';
import { WIDGETS } from '../src/widgets.js';
import { createWorld, flush } from './helpers/world.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);
const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

const allFields = [
  ...(manifest.config_schema ?? []),
  ...[
    ...(manifest.actions ?? []),
    ...(manifest.scene_triggers ?? []),
    ...(manifest.scene_actions ?? []),
  ].flatMap((item) => item.fields ?? []),
  ...(manifest.widgets ?? []).flatMap((widget) => widget.settings ?? []),
];

// The handlers the integration actually registers on the SDK.
const { gladys: registered, stop } = await createWorld({ connect: false, mochad: false });
await stop();
const handlerKeys = (prefix) =>
  Object.keys(registered.handlers)
    .filter((key) => key.startsWith(prefix))
    .map((key) => key.slice(prefix.length));

const keysOf = (list) => (list ?? []).map((entry) => entry.key);
const optionValues = (field) => field.options.map((option) => option.value);
const field = (list, key) => list.find((entry) => entry.key === key);

test('identity: name, image, cover, local transport, categories', () => {
  assert.equal(manifest.name, 'Mochad (X10)');
  assert.equal(manifest.type, 'device');
  assert.match(manifest.docker_image, /^ghcr\.io\/guim31\/gladys-mochad:/);
  assert.equal(
    manifest.cover_image,
    'https://raw.githubusercontent.com/guim31/gladys-mochad/main/cover.png',
  );
  assert.deepEqual(manifest.transports, ['local']);
  assert.deepEqual(manifest.categories, ['lighting', 'security', 'protocols']);
  assert.equal(manifest.network_discovery, undefined);
});

test('Gladys 5.1.0 at least: widgets, scene triggers and actions', () => {
  const match = manifest.gladys_version.match(/>=\s*(\d+)\.(\d+)\.(\d+)/);
  assert.ok(match, 'gladys_version must declare a minimum version');
  const [major, minor] = match.slice(1).map(Number);
  assert.ok(major > 5 || (major === 5 && minor >= 1), manifest.gladys_version);
});

test('every manifest action has a handler, and vice versa', () => {
  assert.deepEqual(keysOf(manifest.actions).sort(), handlerKeys('action:').sort());
});

test('every scene action has a handler, with the commands of the code', () => {
  assert.deepEqual(keysOf(manifest.scene_actions).sort(), Object.keys(SCENE_ACTIONS).sort());
  assert.deepEqual(handlerKeys('sceneAction:').sort(), keysOf(manifest.scene_actions).sort());
  const action = field(manifest.scene_actions, 'send_command');
  assert.deepEqual(optionValues(field(action.fields, 'command')), COMMANDS);
  assert.deepEqual(optionValues(field(action.fields, 'protocol')), ['pl', 'rf']);
  assert.equal(action.outputs, undefined);
});

test('every scene trigger is fired by the code, with its filters and variables in the data', async (t) => {
  assert.deepEqual(keysOf(manifest.scene_triggers).sort(), Object.values(TRIGGERS).sort());
  const world = await createWorld();
  t.after(() => world.stop());
  world.mochad.inject('Rx PL HouseUnit: E5');
  world.mochad.inject('Rx PL House: E Func: On');
  world.mochad.inject('Rx PL House: E Func: All units off');
  world.mochad.inject('Rx RFSEC Addr: 91:3C:00 Func: Panic_KR10A');
  await flush(world);
  for (const trigger of manifest.scene_triggers) {
    const fired = world.fake.sceneEvents.filter((event) => event.key === trigger.key);
    assert.ok(fired.length > 0, `${trigger.key} fired`);
    for (const event of fired) {
      for (const key of [...keysOf(trigger.fields), ...keysOf(trigger.variables)]) {
        assert.ok(key in event.data, `"${key}" is in the data of ${trigger.key}`);
      }
      for (const variable of trigger.variables) {
        assert.equal(
          typeof event.data[variable.key],
          variable.type,
          `${trigger.key}.${variable.key}`,
        );
      }
    }
  }
  const command = field(manifest.scene_triggers, TRIGGERS.COMMAND);
  assert.deepEqual(optionValues(field(command.fields, 'house')), HOUSES);
  assert.deepEqual(
    optionValues(field(command.fields, 'unit')),
    Array.from({ length: 16 }, (_, i) => String(i + 1)),
  );
  assert.deepEqual(optionValues(field(command.fields, 'function')), [
    'on',
    'off',
    'dim',
    'bright',
    'all_lights_on',
    'all_lights_off',
    'all_units_off',
  ]);
  const security = field(manifest.scene_triggers, TRIGGERS.SECURITY);
  assert.deepEqual(optionValues(field(security.fields, 'key')), SECURITY_KEYS);
});

test('every widget has its handlers, and vice versa', () => {
  assert.deepEqual(keysOf(manifest.widgets), [WIDGET_KEY]);
  assert.deepEqual(Object.keys(WIDGETS), [WIDGET_KEY]);
  assert.deepEqual(handlerKeys('widget:'), [WIDGET_KEY]);
  assert.deepEqual(handlerKeys('widgetAction:'), [WIDGET_KEY]);
});

test('config_schema defaults and options are the ones of the code', () => {
  for (const entry of manifest.config_schema) {
    if (entry.default !== undefined) {
      assert.equal(DEFAULT_CONFIG[entry.key], entry.default, entry.key);
    }
  }
  assert.deepEqual(
    Object.keys(DEFAULT_CONFIG).sort(),
    manifest.config_schema
      .filter((entry) => entry.type !== 'section')
      .map((entry) => entry.key)
      .sort(),
  );
  assert.deepEqual(optionValues(field(manifest.config_schema, 'language')), LANGUAGES);
});

test('section fields are purely presentational', () => {
  for (const section of manifest.config_schema.filter((entry) => entry.type === 'section')) {
    assert.equal(section.required, undefined);
    assert.equal(section.default, undefined);
    for (const link of section.links ?? []) {
      assert.match(link.url, /^https:\/\//);
    }
  }
});

test('dynamic selects declare the devices source and no static options', () => {
  const dynamic = allFields.filter((entry) => entry.source !== undefined);
  assert.ok(dynamic.length >= 1);
  for (const entry of dynamic) {
    assert.equal(entry.source, 'devices');
    assert.equal(entry.options, undefined, entry.key);
  }
});

test('number fields have integer bounds (the form has no step)', () => {
  for (const entry of allFields.filter((f) => f.type === 'number')) {
    for (const key of ['min', 'max', 'default']) {
      if (entry[key] !== undefined) {
        assert.ok(Number.isInteger(entry[key]), `${entry.key}.${key}`);
      }
    }
  }
});

test('actions and scenes: no secret field, no default where the core applies none', () => {
  // GladysAssistant/Gladys#3154 and #3155.
  for (const action of manifest.actions) {
    for (const entry of action.fields ?? []) {
      assert.notEqual(entry.type, 'secret', `${action.key}.${entry.key}`);
      assert.equal(entry.default, undefined, `${action.key}.${entry.key}`);
    }
  }
  for (const item of [...manifest.scene_triggers, ...manifest.scene_actions]) {
    for (const entry of item.fields ?? []) {
      assert.notEqual(entry.type, 'secret', `${item.key}.${entry.key}`);
      assert.equal(entry.default, undefined, `${item.key}.${entry.key}`);
    }
  }
  for (const trigger of manifest.scene_triggers) {
    for (const entry of trigger.fields ?? []) {
      assert.notEqual(entry.type, 'boolean', `${trigger.key}.${entry.key}`);
    }
  }
});

test('the manifest version is the package version, and the image is tagged with it', () => {
  assert.equal(manifest.version, pkg.version);
  assert.ok(manifest.docker_image.endsWith(`:${manifest.version}`));
});

test('the catalog description holds 10 to 100 characters per language', () => {
  for (const [lang, text] of Object.entries(manifest.description)) {
    assert.ok(text.length >= 10 && text.length <= 100, `description.${lang}: ${text.length}`);
  }
});
