// -----------------------------------------------------------------------------
// Integration configuration: defaults (they mirror the `default` values of the
// manifest `config_schema`, see test/manifest.test.js) and normalization, so
// the rest of the code never deals with strings, blanks or `undefined`.
//
// The X10 modules are declared in one text field, one entry per module,
// separated by commas, semicolons or line breaks:
//
//   A1 light, A2 switch, B3 xdim, C1 switch rf, D5 motion
//
// An entry holds an X10 address (house code A-P, unit 1-16), a type and a
// medium, in any order:
//
//   switch   appliance module (on/off), the default type
//   light    lamp module: on/off and brightness through relative dim/bright
//            steps (the standard X10 lamp modules, LM465 and the like)
//   xdim     lamp module with the extended preset dim (LM14A and the two-way
//            modules): on/off and an absolute brightness
//   motion   a motion sensor that sends standard codes (MS14A, MS16A
//            "Hawkeye"): On when it sees motion, Off a while after
//   pl       send through the power line (CM15A), the default
//   rf       send by radio (CM19A, or a CM15A to an RF-only receiver)
// -----------------------------------------------------------------------------

export const LANGUAGES = ['en', 'fr', 'de', 'es'];

export const MODULE_TYPES = ['switch', 'light', 'xdim', 'motion'];
export const MEDIA = ['pl', 'rf'];

// mochad listens on TCP 1099 (1100 is its XML flavour, 1101 OpenRemote).
export const DEFAULT_PORT = 1099;

export const DEFAULT_CONFIG = {
  host: '',
  port: DEFAULT_PORT,
  modules: '',
  language: 'fr',
};

const ADDRESS = /^([a-p])(1[0-6]|[1-9])$/i;

const text = (value) => (typeof value === 'string' ? value.trim() : '');

/** `mochad://192.0.2.10:1099/` or `192.0.2.10:1099` → `192.0.2.10`. */
export function normalizeHost(value) {
  let host = text(value);
  if (!host) {
    return '';
  }
  host = host.replace(/^[a-z]+:\/\//i, '').replace(/\/.*$/, '');
  const withPort = host.match(/^([^:[\]]+):\d+$/);
  return (withPort ? withPort[1] : host).replace(/^\[|\]$/g, '');
}

function normalizePort(value) {
  const port = Number(value);
  return Number.isInteger(port) && port >= 1 && port <= 65535 ? port : DEFAULT_PORT;
}

/** `a1` → `{ house: 'A', unit: 1, address: 'A1' }`, null when not an X10 address. */
export function parseAddress(value) {
  const match = String(value ?? '')
    .trim()
    .match(ADDRESS);
  if (!match) {
    return null;
  }
  const house = match[1].toUpperCase();
  const unit = Number(match[2]);
  return { house, unit, address: `${house}${unit}` };
}

/**
 * Parses the `modules` field.
 * @returns {{ modules: Array<{ address, house, unit, type, medium }>, invalid: string[] }}
 *   one module per address (the last entry wins), the entries not understood
 */
export function parseModules(value) {
  const byAddress = new Map();
  const invalid = [];
  for (const entry of text(value).split(/[,;\n\r]+/)) {
    const words = entry.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      continue;
    }
    let address = null;
    let type = 'switch';
    let medium = 'pl';
    let understood = true;
    for (const word of words) {
      const lower = word.toLowerCase();
      if (!address && parseAddress(word)) {
        address = parseAddress(word);
      } else if (MODULE_TYPES.includes(lower)) {
        type = lower;
      } else if (MEDIA.includes(lower)) {
        medium = lower;
      } else {
        understood = false;
      }
    }
    // The extended preset dim only exists on the power line, and a motion
    // sensor only sends.
    if (!address || (type === 'xdim' && medium === 'rf')) {
      understood = false;
    }
    if (!understood) {
      invalid.push(entry.trim());
      continue;
    }
    byAddress.set(address.address, { ...address, type, medium });
  }
  return { modules: [...byAddress.values()], invalid };
}

/**
 * @param {Record<string, unknown>} raw the configuration returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const { modules, invalid } = parseModules(source.modules);
  return {
    host: normalizeHost(source.host),
    port: normalizePort(source.port),
    modules,
    invalid,
    language: LANGUAGES.includes(source.language) ? source.language : DEFAULT_CONFIG.language,
  };
}
