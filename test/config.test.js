import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, normalizeConfig, normalizeHost, parseModules } from '../src/config.js';

test('defaults when nothing is configured', () => {
  assert.deepEqual(normalizeConfig({}), {
    host: '',
    port: 1099,
    modules: [],
    invalid: [],
    language: DEFAULT_CONFIG.language,
  });
  assert.equal(normalizeConfig(null).port, 1099);
});

test('host: scheme, port and path removed', () => {
  assert.equal(normalizeHost(' 192.0.2.10 '), '192.0.2.10');
  assert.equal(normalizeHost('mochad://192.0.2.10:1099/'), '192.0.2.10');
  assert.equal(normalizeHost('raspberrypi.local:1099'), 'raspberrypi.local');
  assert.equal(normalizeHost('[2001:db8::1]'), '2001:db8::1');
});

test('port: an integer from 1 to 65535, else 1099', () => {
  assert.equal(normalizeConfig({ port: 1100 }).port, 1100);
  assert.equal(normalizeConfig({ port: '1101' }).port, 1101);
  assert.equal(normalizeConfig({ port: 70000 }).port, 1099);
  assert.equal(normalizeConfig({ port: 'abc' }).port, 1099);
});

test('modules: address, type and medium in any order, any separator, any case', () => {
  const { modules, invalid } = parseModules('a1 light; A2\nb3 XDIM, rf C1 switch,P16 motion rf,');
  assert.deepEqual(invalid, []);
  assert.deepEqual(modules, [
    { house: 'A', unit: 1, address: 'A1', type: 'light', medium: 'pl' },
    { house: 'A', unit: 2, address: 'A2', type: 'switch', medium: 'pl' },
    { house: 'B', unit: 3, address: 'B3', type: 'xdim', medium: 'pl' },
    { house: 'C', unit: 1, address: 'C1', type: 'switch', medium: 'rf' },
    { house: 'P', unit: 16, address: 'P16', type: 'motion', medium: 'rf' },
  ]);
});

test('modules: the entries not understood are reported, one module per address', () => {
  const { modules, invalid } = parseModules(
    'A1 light, Q1, A17 switch, A2 lamp, B1 xdim rf, A1 switch',
  );
  assert.deepEqual(invalid, ['Q1', 'A17 switch', 'A2 lamp', 'B1 xdim rf']);
  assert.deepEqual(
    modules.map((m) => `${m.address} ${m.type}`),
    ['A1 switch'],
  );
});

test('language: one of the four, French by default', () => {
  assert.equal(normalizeConfig({ language: 'de' }).language, 'de');
  assert.equal(normalizeConfig({ language: 'it' }).language, 'fr');
});
