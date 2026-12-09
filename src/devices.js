// -----------------------------------------------------------------------------
// The Gladys devices of the integration.
//
// X10 modules declared in the configuration (external id from the X10
// address, `module:a1`):
//
//   switch   switch/binary                appliance module, controllable
//   light    light/binary                 lamp module, controllable
//            light/brightness (%)         relative steps (PL only), controllable
//   xdim     light/binary, light/brightness (%) through the extended preset dim
//   motion   motion-sensor/binary         a sensor sending standard codes (Hawkeye)
//
// Discovered when they transmit (or found in mochad's status dump):
//
//   security motion sensor (MS10A, SP554A)   motion-sensor/binary, battery-low/binary
//   security door/window sensor (DS10A/12A)  opening-sensor/binary (0 = open,
//                                            1 = closed), battery-low/binary, tamper/binary
//   security remote (KR10A, KR15A, SH624)    text/text, the last key pressed
//   X10 transmitter on an address not declared as a module (remote, wall
//   controller, palm pad...)                 button/click: 7 on, 8 off, 9 dim, 10 bright
//
// X10 is one-way: no module confirms a command (has_feedback: false). States
// come from what mochad sends and receives. Nothing is polled
// (should_poll: false): mochad pushes every event.
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES as CATEGORIES,
  DEVICE_FEATURE_TYPES as TYPES,
  DEVICE_FEATURE_UNITS as UNITS,
} from '@gladysassistant/integration-sdk';

// Gladys: an opening sensor publishes 0 when open, 1 when closed.
export const OPENING = { OPEN: 0, CLOSED: 1 };

// BUTTON_STATUS of the Gladys core.
export const BUTTON = { ON: 7, OFF: 8, DIM: 9, BRIGHT: 10 };

export const SECURITY_KEYS = ['arm_away', 'arm_home', 'disarm', 'lights_on', 'lights_off', 'panic'];

export const NAMES = {
  en: {
    switch: 'Power',
    light: 'Light',
    brightness: 'Brightness',
    motion: 'Motion',
    battery: 'Battery low',
    opening: 'Opening',
    tamper: 'Tamper',
    key: 'Last key',
    button: 'Button',
    deviceSwitch: 'X10 module',
    deviceLight: 'X10 lamp',
    deviceMotion: 'X10 motion sensor',
    deviceContact: 'X10 door/window sensor',
    deviceRemote: 'X10 security remote',
    deviceTransmitter: 'X10 remote',
  },
  fr: {
    switch: 'Alimentation',
    light: 'Lumière',
    brightness: 'Luminosité',
    motion: 'Mouvement',
    battery: 'Pile faible',
    opening: 'Ouverture',
    tamper: 'Sabotage',
    key: 'Dernière touche',
    button: 'Bouton',
    deviceSwitch: 'Module X10',
    deviceLight: 'Lampe X10',
    deviceMotion: 'Détecteur de mouvement X10',
    deviceContact: "Détecteur d'ouverture X10",
    deviceRemote: 'Télécommande de sécurité X10',
    deviceTransmitter: 'Télécommande X10',
  },
  de: {
    switch: 'Strom',
    light: 'Licht',
    brightness: 'Helligkeit',
    motion: 'Bewegung',
    battery: 'Batterie schwach',
    opening: 'Öffnung',
    tamper: 'Sabotage',
    key: 'Letzte Taste',
    button: 'Taste',
    deviceSwitch: 'X10-Modul',
    deviceLight: 'X10-Lampe',
    deviceMotion: 'X10-Bewegungsmelder',
    deviceContact: 'X10-Tür-/Fensterkontakt',
    deviceRemote: 'X10-Sicherheitsfernbedienung',
    deviceTransmitter: 'X10-Fernbedienung',
  },
  es: {
    switch: 'Alimentación',
    light: 'Luz',
    brightness: 'Brillo',
    motion: 'Movimiento',
    battery: 'Batería baja',
    opening: 'Apertura',
    tamper: 'Sabotaje',
    key: 'Última tecla',
    button: 'Botón',
    deviceSwitch: 'Módulo X10',
    deviceLight: 'Lámpara X10',
    deviceMotion: 'Detector de movimiento X10',
    deviceContact: 'Detector de apertura X10',
    deviceRemote: 'Mando de seguridad X10',
    deviceTransmitter: 'Mando X10',
  },
};

// Security remote keys, shown in the `key` text feature and the widget.
export const KEY_NAMES = {
  en: {
    arm_away: 'Arm (away)',
    arm_home: 'Arm (home)',
    disarm: 'Disarm',
    lights_on: 'Lights on',
    lights_off: 'Lights off',
    panic: 'Panic',
  },
  fr: {
    arm_away: 'Armer (absent)',
    arm_home: 'Armer (présent)',
    disarm: 'Désarmer',
    lights_on: 'Lumières allumées',
    lights_off: 'Lumières éteintes',
    panic: 'Panique',
  },
  de: {
    arm_away: 'Scharf (abwesend)',
    arm_home: 'Scharf (zu Hause)',
    disarm: 'Unscharf',
    lights_on: 'Licht an',
    lights_off: 'Licht aus',
    panic: 'Panik',
  },
  es: {
    arm_away: 'Armar (ausente)',
    arm_home: 'Armar (en casa)',
    disarm: 'Desarmar',
    lights_on: 'Luces encendidas',
    lights_off: 'Luces apagadas',
    panic: 'Pánico',
  },
};

const feature = (ids, key, name, category, type, extra = {}) => ({
  name,
  external_id: ids.feature(key),
  category,
  type,
  read_only: true,
  has_feedback: false,
  min: 0,
  max: 1,
  ...extra,
});

const device = (ids, name, params, features) => ({
  name,
  external_id: ids.device,
  should_poll: false,
  params: Object.entries(params).map(([key, value]) => ({ name: key, value: String(value) })),
  features,
});

/** Ids of a module (X10 address), a security device, a transmitter. */
export const moduleIds = (gladys, address) => gladys.externalIds('module', address.toLowerCase());
export const securityIds = (gladys, address, eightBit) =>
  gladys.externalIds(eightBit ? 'rfsec8' : 'rfsec', address.toLowerCase());
export const transmitterIds = (gladys, address) =>
  gladys.externalIds('transmitter', address.toLowerCase());

/** True when a light module has a brightness feature (not by radio). */
export const dimmable = (module) =>
  module.type === 'xdim' || (module.type === 'light' && module.medium === 'pl');

/** A module declared in the configuration. */
export function buildModuleDevice(gladys, module, language) {
  const names = NAMES[language];
  const ids = moduleIds(gladys, module.address);
  const params = { address: module.address, type: module.type, medium: module.medium };
  if (module.type === 'switch') {
    return device(ids, `${names.deviceSwitch} ${module.address}`, params, [
      feature(ids, 'switch', names.switch, CATEGORIES.SWITCH, TYPES.SWITCH.BINARY, {
        read_only: false,
      }),
    ]);
  }
  if (module.type === 'motion') {
    return device(ids, `${names.deviceMotion} ${module.address}`, params, [
      feature(ids, 'motion', names.motion, CATEGORIES.MOTION_SENSOR, TYPES.SENSOR.BINARY),
    ]);
  }
  const features = [
    feature(ids, 'light', names.light, CATEGORIES.LIGHT, TYPES.LIGHT.BINARY, { read_only: false }),
  ];
  if (dimmable(module)) {
    features.push(
      feature(ids, 'brightness', names.brightness, CATEGORIES.LIGHT, TYPES.LIGHT.BRIGHTNESS, {
        read_only: false,
        min: 0,
        max: 100,
        unit: UNITS.PERCENT,
      }),
    );
  }
  return device(ids, `${names.deviceLight} ${module.address}`, params, features);
}

/** A security sensor or remote, from its first message. */
export function buildSecurityDevice(gladys, { address, eightBit, sensor, model }, language) {
  const names = NAMES[language];
  const ids = securityIds(gladys, address, eightBit);
  const label = eightBit ? `0x${address}` : address.match(/../g).join(':');
  const params = { address: label, kind: sensor, model };
  const battery = () =>
    feature(ids, 'battery', names.battery, CATEGORIES.BATTERY_LOW, TYPES.BATTERY_LOW.BINARY);
  if (sensor === 'motion') {
    const features = [
      feature(ids, 'motion', names.motion, CATEGORIES.MOTION_SENSOR, TYPES.SENSOR.BINARY),
    ];
    // The SP554A reports no battery.
    if (model !== 'SP554A') {
      features.push(battery());
    }
    return device(ids, `${names.deviceMotion} ${label}`, params, features);
  }
  if (sensor === 'contact') {
    return device(ids, `${names.deviceContact} ${label}`, params, [
      feature(ids, 'opening', names.opening, CATEGORIES.OPENING_SENSOR, TYPES.SENSOR.BINARY),
      battery(),
      feature(ids, 'tamper', names.tamper, CATEGORIES.TAMPER, TYPES.SENSOR.BINARY),
    ]);
  }
  return device(ids, `${names.deviceRemote} ${label}`, params, [
    feature(ids, 'key', names.key, CATEGORIES.TEXT, TYPES.TEXT.TEXT, { max: 0 }),
  ]);
}

/** A transmitter on an address that is not a declared module. */
export function buildTransmitterDevice(gladys, address, language) {
  const names = NAMES[language];
  const ids = transmitterIds(gladys, address);
  return device(ids, `${names.deviceTransmitter} ${address}`, { address }, [
    feature(ids, 'button', names.button, CATEGORIES.BUTTON, TYPES.BUTTON.CLICK, { max: 25 }),
  ]);
}
