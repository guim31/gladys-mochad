// -----------------------------------------------------------------------------
// The mochad text protocol (mochad 0.1.x, by Brian Uechi, GPL-3.0; formats read
// in its decode.c, encode.c and x10state.c, not copied).
//
// Commands sent to mochad, one per line, case-insensitive:
//
//   pl a1 on | off              power line, one module
//   pl a1 dim 0..31 | bright    relative steps
//   pl a1 xdim 0..63            extended preset dim (absolute level)
//   pl a all_lights_off | all_lights_on | all_units_off
//   rf a1 on | off | dim | bright
//   st                          status dump (modules, security sensors)
//
// Lines mochad writes to every client, prefixed with "MM/DD HH:MM:SS ":
//
//   Rx PL HouseUnit: A1                      an address (selects the unit)
//   Rx PL House: A Func: On                  a function for the selected units
//   Tx PL House: A Func: Dim(15)             the same, with a step count
//   Tx PL HouseUnit: B3 Func: Ext code 1, data, control Data: 28 Command: 31
//                                            extended preset dim (level in hex)
//   Rx RF HouseUnit: C3 Func: Off            radio on/off, address included
//   Rx RF House: C Func: Bright              radio dim/bright, no unit
//   Rx RFSEC Addr: C6:1B:00 Func: Motion_alert_MS10A    17-bit security
//   Rx RFSEC Addr: 0x11 Func: Lights_Off_SH624          8-bit security
//
// "Rx" is what the controller received, "Tx" what mochad sent (for any client,
// including us, and its RF to PL repeater).
// -----------------------------------------------------------------------------

export const X10_FUNCTIONS = {
  'All units off': 'all_units_off',
  'All lights on': 'all_lights_on',
  'All lights off': 'all_lights_off',
  On: 'on',
  Off: 'off',
  Dim: 'dim',
  Bright: 'bright',
  // Answers of two-way modules to a status request: the module is on / off.
  'Status on': 'on',
  'Status off': 'off',
};

// Command code of the extended preset dim (X10 extended code 1, 0x31).
const PRESET_DIM = 0x31;

// Highest level of the extended preset dim: 6 bits (mochad itself records 63
// for a module switched on).
export const XDIM_MAX = 63;
// Highest relative step count mochad sends in one command (5 bits).
export const DIM_STEPS = 31;
// Steps a standard X10 lamp module takes from full to off (the CM11A
// protocol document: dim amounts 0 to 22 for 0 to 100 %). Home Assistant
// assumes 31; nothing here can tell without the hardware.
export const FULL_RANGE_STEPS = 22;

const TIMESTAMP = /^\d\d\/\d\d \d\d:\d\d:\d\d /;

/**
 * The meaning of a security function name.
 * @returns {null | { sensor: 'motion'|'contact'|'remote', alert?, low?, tamper?, key?, model }}
 */
export function parseSecurityFunction(name) {
  let match = name.match(/^Motion_(alert|normal)(_low)?(?:_Home_Away)?_(MS10A|SP554A)$/);
  if (match) {
    return {
      sensor: 'motion',
      alert: match[1] === 'alert',
      low: Boolean(match[2]),
      model: match[3],
    };
  }
  match = name.match(/^Contact_(alert|normal)_(?:min|max)(_tamper)?(_low)?_(DS10A|DS12A)$/);
  if (match) {
    return {
      sensor: 'contact',
      alert: match[1] === 'alert',
      tamper: Boolean(match[2]),
      low: Boolean(match[3]),
      model: match[4],
    };
  }
  match = name.match(
    /^(Arm_Home|Arm_Away|Arm|Disarm|Lights_On|Lights_Off|Panic)(?:_(?:min|max))?_(KR10A|KR15A|SH624)$/,
  );
  if (match) {
    const key = { Arm: 'arm_away' }[match[1]] ?? match[1].toLowerCase();
    return { sensor: 'remote', key, model: match[2] };
  }
  return null;
}

// Models of the 8-bit security address (SH624 console, SP554A sensor): the
// status dump prints every address on 6 hex digits, the name tells which.
const EIGHT_BIT_MODELS = new Set(['SH624', 'SP554A']);

/**
 * A stateful reader of mochad lines: the status dump spans several lines.
 * @returns {(line: string) => object | null}
 */
export function createLineParser() {
  let section = null;
  return (raw) => {
    const line = String(raw).replace(/\r/g, '').replace(TIMESTAMP, '').trim();
    if (!line) {
      return null;
    }
    // Status dump ("st").
    if (line === 'Device selected') {
      section = 'selected';
      return null;
    }
    if (line === 'Device status') {
      section = 'status';
      return null;
    }
    if (line === 'Security sensor status') {
      section = 'security';
      return null;
    }
    if (line === 'End status') {
      section = null;
      return { kind: 'status-end' };
    }
    let match = line.match(/^House ([A-P]): (.+)$/);
    if (match && section) {
      if (section !== 'status') {
        return null;
      }
      const units = [];
      for (const pair of match[2].split(',')) {
        const [unit, state] = pair.split('=');
        if (/^\d+$/.test(unit) && (state === '0' || state === '1')) {
          units.push({ unit: Number(unit), on: state === '1' });
        }
      }
      return { kind: 'status-house', house: match[1], units };
    }
    match = line.match(/^Sensor addr: ([0-9A-F]{6}) Last: \d+:\d+ (\S+)$/);
    if (match) {
      const meaning = parseSecurityFunction(match[2]);
      if (!meaning) {
        return null;
      }
      const eightBit = EIGHT_BIT_MODELS.has(meaning.model);
      return {
        kind: 'status-sensor',
        address: eightBit ? match[1].slice(4) : match[1],
        eightBit,
        ...meaning,
      };
    }
    // Live events.
    match = line.match(/^(Rx|Tx) (PL|RF) HouseUnit: ([A-P])(1[0-6]|[1-9])$/);
    if (match) {
      return {
        kind: 'address',
        received: match[1] === 'Rx',
        medium: match[2].toLowerCase(),
        house: match[3],
        unit: Number(match[4]),
      };
    }
    match = line.match(
      /^(Rx|Tx) PL HouseUnit: ([A-P])(1[0-6]|[1-9]) Func: .* Data: ([0-9A-F]{2}) Command: ([0-9A-F]{2})$/,
    );
    if (match) {
      if (parseInt(match[5], 16) !== PRESET_DIM) {
        return null;
      }
      return {
        kind: 'xdim',
        received: match[1] === 'Rx',
        medium: 'pl',
        house: match[2],
        unit: Number(match[3]),
        level: parseInt(match[4], 16) & XDIM_MAX,
      };
    }
    match = line.match(/^(Rx|Tx) RF HouseUnit: ([A-P])(1[0-6]|[1-9]) Func: (On|Off)$/);
    if (match) {
      return {
        kind: 'unit-function',
        received: match[1] === 'Rx',
        medium: 'rf',
        house: match[2],
        unit: Number(match[3]),
        func: X10_FUNCTIONS[match[4]],
      };
    }
    match = line.match(/^(Rx|Tx) (PL|RF) House: ([A-P]) Func: ([A-Za-z ]+?)(?:\((\d+)\))?$/);
    if (match) {
      const func = X10_FUNCTIONS[match[4]];
      if (!func) {
        return null;
      }
      return {
        kind: 'house-function',
        received: match[1] === 'Rx',
        medium: match[2].toLowerCase(),
        house: match[3],
        func,
        // RF dim/bright are single steps; PL ones carry their count.
        steps: match[5] === undefined ? 1 : Number(match[5]),
        // A two-way module answering a status request.
        ...(match[4].startsWith('Status') && { status: true }),
      };
    }
    match = line.match(
      /^(Rx|Tx) RFSEC Addr: (?:0x([0-9A-F]{2})|([0-9A-F]{2}):([0-9A-F]{2}):([0-9A-F]{2})) Func: (\S+)$/,
    );
    if (match) {
      const meaning = parseSecurityFunction(match[6]);
      if (!meaning) {
        return null;
      }
      const eightBit = match[2] !== undefined;
      return {
        kind: 'security',
        received: match[1] === 'Rx',
        address: eightBit ? match[2] : `${match[3]}${match[4]}${match[5]}`,
        eightBit,
        ...meaning,
      };
    }
    return null;
  };
}

// --- Commands ----------------------------------------------------------------

const unitAddress = (house, unit) => `${house}${unit}`.toLowerCase();

/** `pl a1 on`, `rf b3 off` */
export const onOffCommand = (medium, house, unit, on) =>
  `${medium} ${unitAddress(house, unit)} ${on ? 'on' : 'off'}`;

/** Relative dim or bright, `steps` 1..31 (PL), a single step on RF. */
export function stepCommand(medium, house, unit, direction, steps) {
  if (medium === 'rf') {
    return `rf ${unitAddress(house, unit)} ${direction}`;
  }
  const count = Math.max(1, Math.min(DIM_STEPS, Math.round(steps)));
  return `pl ${unitAddress(house, unit)} ${direction} ${count}`;
}

/** Extended preset dim, level 0..63. */
export const xdimCommand = (house, unit, level) =>
  `pl ${unitAddress(house, unit)} xdim ${Math.max(0, Math.min(XDIM_MAX, Math.round(level)))}`;

/** `pl a all_lights_off` */
export const houseCommand = (house, func) => `pl ${house.toLowerCase()} ${func}`;

export const STATUS_COMMAND = 'st';
