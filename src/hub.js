// -----------------------------------------------------------------------------
// The hub: one connection to mochad, the X10 state of the declared modules,
// the security devices and transmitters heard, and everything Gladys asks.
//
// X10 addresses a module in two frames: an address ("A1"), then a function
// for the house code ("A On"), which applies to every unit addressed since the
// last function. The hub follows that selection exactly as mochad does
// (x10state.c), for what the controller receives (Rx) and what mochad sends
// (Tx, ours included): the states come from these lines, never from a guess
// after a command.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { MochadConnection } from './connection.js';
import {
  BUTTON,
  KEY_NAMES,
  OPENING,
  buildModuleDevice,
  buildSecurityDevice,
  buildTransmitterDevice,
  dimmable,
  moduleIds,
  securityIds,
  transmitterIds,
} from './devices.js';
import { ActionFailure, ERRORS, REPORTS, STATUS, localized } from './messages.js';
import { ProblemLog } from './problems.js';
import {
  DIM_STEPS,
  FULL_RANGE_STEPS,
  STATUS_COMMAND,
  XDIM_MAX,
  createLineParser,
  houseCommand,
  onOffCommand,
  stepCommand,
  xdimCommand,
} from './protocol.js';

const logger = createLogger({ name: 'mochad' });

export const WIDGET_KEY = 'x10';
export const TRIGGERS = {
  COMMAND: 'x10_command_received',
  SECURITY: 'security_remote_pressed',
};
export const COMMANDS = [
  'on',
  'off',
  'dim',
  'bright',
  'xdim',
  'all_lights_on',
  'all_lights_off',
  'all_units_off',
];
export const HOUSES = 'ABCDEFGHIJKLMNOP'.split('');

// Remotes and sensors repeat their frame several times per press.
const REPEAT_WINDOW_MS = 1500;
// Unchanged states are re-sent this often (Gladys shows "no recent value"
// after 48 h), checked every hour.
const HEARTBEAT_MS = 6 * 60 * 60 * 1000;
const HEARTBEAT_CHECK_MS = 60 * 60 * 1000;
// What an action waits for mochad.
const ACTION_WAIT_MS = 5000;

const LIGHT_TYPES = new Set(['light', 'xdim']);
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const stepsToPercent = (steps) => (steps * 100) / FULL_RANGE_STEPS;

export class Hub {
  /**
   * @param {object} options
   * @param {object} options.gladys GladysIntegration (or the SDK's fake)
   * @param {boolean} [options.timers] run the heartbeat timer
   * @param {() => number} [options.now] clock
   * @param {object} [options.timings] connection timings (tests)
   * @param {Function} [options.createConnection] test seam
   */
  constructor({ gladys, timers = true, now = Date.now, timings, createConnection }) {
    this.gladys = gladys;
    this.timers = timers;
    this.now = now;
    this.timings = timings;
    this.createConnection = createConnection;
    this.problems = new ProblemLog(logger);
    this.config = null;
    this.connection = null;
    this.modules = new Map(); // 'A1' → module
    this.moduleStates = new Map(); // 'A1' → { on, brightness }
    this.selection = new Map(); // 'A' → { units: Set, afterFunction }
    this.security = new Map(); // device external id → { address, eightBit, sensor, model }
    this.transmitters = new Set(); // 'B2'
    this.lastPress = new Map(); // transmitter external id → 'on' | 'off' | 'dim' | 'bright'
    this.states = new Map(); // feature external id → state
    this.recent = new Map(); // repeat filter: key → time
    this.parse = createLineParser();
    this.statusWaiters = [];
    this.heartbeatTimer = null;
    this.running = Promise.resolve();
  }

  get language() {
    return this.config?.language ?? 'fr';
  }

  get connected() {
    return Boolean(this.connection?.ready);
  }

  // --- Lifecycle ---------------------------------------------------------------

  async start(config) {
    this.restoreCreatedDevices();
    await this.apply(config);
    if (this.timers && !this.heartbeatTimer) {
      this.heartbeatTimer = setInterval(() => {
        this.publishAll().catch(() => {});
      }, HEARTBEAT_CHECK_MS);
      this.heartbeatTimer.unref?.();
    }
  }

  /** Gladys restarted: everything is published again. */
  async resync(config) {
    this.restoreCreatedDevices();
    this.shownStatus = null; // a restarted Gladys shows no status
    await this.apply(config);
    if (this.connected) {
      await this.status(true);
    } else if (this.config.host) {
      const { host, port } = this.config;
      await this.status(false, localized(STATUS, 'unreachable', { host, port }));
    }
    await this.publishAll();
  }

  async reconfigure(config) {
    await this.apply(config);
  }

  stop() {
    clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = null;
    this.connection?.stop();
    this.connection = null;
  }

  async apply(config) {
    const previous = this.config;
    this.config = config;
    if (config.invalid.length > 0) {
      logger.warn(`Modules not understood, ignored: ${config.invalid.join(', ')}`);
    }
    this.modules = new Map(config.modules.map((module) => [module.address, module]));
    for (const address of this.moduleStates.keys()) {
      if (!this.modules.has(address)) {
        this.moduleStates.delete(address);
      }
    }
    for (const address of this.modules.keys()) {
      if (!this.moduleStates.has(address)) {
        this.moduleStates.set(address, { on: null, brightness: null });
      }
    }
    await this.publishDiscovered();
    const moved = !previous || previous.host !== config.host || previous.port !== config.port;
    if (moved || !this.connection) {
      this.connection?.stop();
      this.connection = null;
      if (!config.host) {
        await this.status(false, localized(STATUS, 'noHost'));
        return;
      }
      this.connect();
    } else if (this.connected) {
      // Same mochad, new modules: read their state from it.
      await this.send([STATUS_COMMAND]).catch(() => {});
    }
  }

  connect() {
    const { host, port } = this.config;
    const connection = new MochadConnection({
      host,
      port,
      timings: this.timings,
      createConnection: this.createConnection,
    });
    this.connection = connection;
    // mochad only speaks when asked or when X10 traffic flows: the status
    // dump is the first answer, and tells that the connection is real.
    connection.on('open', () => {
      connection.send([STATUS_COMMAND]).catch(() => {});
    });
    connection.on('up', () => {
      if (
        !this.problems.recover('connection', `Connection to mochad at ${host}:${port} restored`)
      ) {
        logger.info(`Connected to mochad at ${host}:${port}`);
      }
      this.status(true).catch(() => {});
    });
    connection.on('down', (error) => {
      logger.debug(`mochad at ${host}:${port}: ${error.message}`);
      this.problems.fail('connection', `mochad at ${host}:${port} unreachable, retrying`);
      this.status(false, localized(STATUS, 'unreachable', { host, port })).catch(() => {});
    });
    connection.on('line', (line) => {
      this.running = this.running
        .then(() => this.onLine(line))
        .catch((err) => {
          logger.error('Failed to handle a mochad line', err);
        });
    });
    connection.start();
  }

  /** Sets the status shown in Gladys, unless it already shows it. */
  async status(connected, message) {
    const shown = JSON.stringify([connected, message ?? null]);
    if (shown === this.shownStatus) {
      return;
    }
    this.shownStatus = shown;
    try {
      await this.gladys.setConnectionStatus(connected, message);
      this.problems.recover('status');
    } catch (err) {
      this.shownStatus = null;
      this.problems.fail('status', `Gladys refused the connection status: ${err.message}`);
    }
  }

  async send(lines) {
    if (!this.connected) {
      const { host, port } = this.config;
      throw new ActionFailure(
        host ? localized(ERRORS, 'unreachable', { host, port }) : localized(ERRORS, 'noHost'),
      );
    }
    await this.connection.send(lines);
  }

  // --- Devices -------------------------------------------------------------------

  /** The security devices and transmitters already added in Gladys. */
  restoreCreatedDevices() {
    for (const device of this.gladys.devices ?? []) {
      const params = Object.fromEntries((device.params ?? []).map((p) => [p.name, p.value]));
      const [type, id] = device.external_id.split(':').slice(-2);
      if ((type === 'rfsec' || type === 'rfsec8') && params.kind) {
        this.security.set(device.external_id, {
          address: id.toUpperCase(),
          eightBit: type === 'rfsec8',
          sensor: params.kind,
          model: params.model,
        });
      } else if (type === 'transmitter') {
        this.transmitters.add(id.toUpperCase());
      }
    }
  }

  devices() {
    const language = this.language;
    return [
      ...[...this.modules.values()].map((module) =>
        buildModuleDevice(this.gladys, module, language),
      ),
      ...[...this.security.values()].map((info) =>
        buildSecurityDevice(this.gladys, info, language),
      ),
      ...[...this.transmitters]
        .filter((address) => !this.modules.has(address))
        .map((address) => buildTransmitterDevice(this.gladys, address, language)),
    ];
  }

  async publishDiscovered() {
    try {
      await this.gladys.publishDiscoveredDevices(this.devices());
      this.problems.recover('discovery');
    } catch (err) {
      this.problems.fail('discovery', `Gladys refused the device list: ${err.message}`);
    }
  }

  async scan() {
    if (this.connected) {
      await this.send([STATUS_COMMAND]).catch(() => {});
      await this.waitStatus(ACTION_WAIT_MS).catch(() => {});
    }
    await this.publishDiscovered();
  }

  async onDeviceCreated() {
    await this.publishAll();
    this.gladys.requestWidgetRefresh(WIDGET_KEY);
  }

  onDeviceChanged() {
    this.gladys.requestWidgetRefresh(WIDGET_KEY);
  }

  // --- States ----------------------------------------------------------------------

  /** Publishes the states that changed (and the old ones due for a heartbeat). */
  async push(entries) {
    for (const [id, state] of entries) {
      this.states.set(id, state);
    }
    await this.publish(entries);
  }

  async publish(entries) {
    if (entries.length === 0) {
      return;
    }
    const states = entries.map(([id, state]) =>
      typeof state === 'object'
        ? { device_feature_external_id: id, text: state.text }
        : { device_feature_external_id: id, state },
    );
    try {
      const { count } = await this.gladys.publishChangedStates(states, { heartbeat: HEARTBEAT_MS });
      this.problems.recover('publish', 'Gladys accepts the states again');
      if (count > 0) {
        this.gladys.requestWidgetRefresh(WIDGET_KEY);
      }
    } catch (err) {
      this.problems.fail('publish', `Gladys refused the states: ${err.message}`);
    }
  }

  async publishAll() {
    await this.publish([...this.states]);
  }

  /** A press: published every time, even the same key twice. */
  async press(id, state) {
    try {
      await this.gladys.publishState(id, state);
    } catch (err) {
      this.problems.fail('publish', `Gladys refused the states: ${err.message}`);
    }
  }

  async publishModule(module) {
    const ids = moduleIds(this.gladys, module.address);
    const { on, brightness } = this.moduleStates.get(module.address) ?? { on: null };
    if (on === null) {
      return;
    }
    const entries = [];
    if (module.type === 'switch') {
      entries.push([ids.feature('switch'), on ? 1 : 0]);
    } else if (module.type === 'motion') {
      entries.push([ids.feature('motion'), on ? 1 : 0]);
    } else {
      entries.push([ids.feature('light'), on ? 1 : 0]);
      if (dimmable(module) && brightness !== null) {
        entries.push([ids.feature('brightness'), brightness]);
      }
    }
    await this.push(entries);
  }

  // --- Lines from mochad -----------------------------------------------------------

  async onLine(line) {
    const event = this.parse(line);
    logger.debug(`mochad: ${line}`);
    if (!event) {
      return;
    }
    switch (event.kind) {
      case 'address':
        this.select(event.house, event.unit);
        return;
      case 'unit-function':
        // mochad applies a radio on/off as an address then a function.
        this.select(event.house, event.unit);
        await this.houseFunction(event);
        return;
      case 'house-function':
        await this.houseFunction(event);
        return;
      case 'xdim':
        await this.onXdim(event);
        return;
      case 'security':
        await this.onSecurity(event);
        return;
      case 'status-house':
        await this.onStatusHouse(event);
        return;
      case 'status-sensor':
        await this.onSecurity({ ...event, received: false, fromStatus: true });
        return;
      case 'status-end':
        for (const resolve of this.statusWaiters.splice(0)) {
          resolve();
        }
        return;
      default:
    }
  }

  select(house, unit) {
    const entry = this.selection.get(house) ?? { units: new Set(), afterFunction: false };
    if (entry.afterFunction) {
      entry.units = new Set();
      entry.afterFunction = false;
    }
    entry.units.add(unit);
    this.selection.set(house, entry);
  }

  /** A repeated frame (same thing heard within REPEAT_WINDOW_MS) is ignored. */
  repeated(key) {
    const now = this.now();
    const last = this.recent.get(key);
    this.recent.set(key, now);
    if (this.recent.size > 500) {
      for (const [entry, time] of this.recent) {
        if (now - time > REPEAT_WINDOW_MS) {
          this.recent.delete(entry);
        }
      }
    }
    return last !== undefined && now - last < REPEAT_WINDOW_MS;
  }

  async houseFunction({ house, func, steps, received, medium, status }) {
    const entry = this.selection.get(house) ?? { units: new Set(), afterFunction: false };
    entry.afterFunction = true;
    this.selection.set(house, entry);

    if (func.startsWith('all_')) {
      for (const module of this.modules.values()) {
        if (module.house !== house || module.type === 'motion') {
          continue;
        }
        if (func === 'all_units_off' || LIGHT_TYPES.has(module.type)) {
          await this.updateModule(module, func === 'all_lights_on' ? 'on' : 'off', 0);
        }
      }
      if (received && !this.repeated(`${house}:${func}`)) {
        await this.fire(TRIGGERS.COMMAND, {
          address: house,
          house,
          unit: '',
          function: func,
          source: medium,
        });
      }
      return;
    }

    for (const unit of [...entry.units].sort((a, b) => a - b)) {
      const address = `${house}${unit}`;
      const module = this.modules.get(address);
      // A radio dim/bright reaches the lamps through the CM15A repeater, which
      // mochad shows as a Tx PL line: counting it here would count it twice.
      if (module && !(medium === 'rf' && (func === 'dim' || func === 'bright'))) {
        await this.updateModule(module, func, steps);
      }
      // A two-way module answering a status request is a state, not a command.
      if (!received || status || this.repeated(`${address}:${func}`)) {
        continue;
      }
      if (!module) {
        await this.onTransmitter(address, func);
      }
      await this.fire(TRIGGERS.COMMAND, {
        address,
        house,
        unit: String(unit),
        function: func,
        source: medium,
      });
    }
  }

  async updateModule(module, func, steps) {
    const state = this.moduleStates.get(module.address);
    if (!state) {
      return; // removed by a configuration change meanwhile
    }
    if (module.type === 'motion') {
      if (func === 'on' || func === 'off') {
        state.on = func === 'on';
      }
    } else if (module.type === 'switch') {
      if (func === 'on' || func === 'off') {
        state.on = func === 'on';
      }
    } else if (func === 'on') {
      // A lamp module switched on from off lights at full brightness.
      if (!state.on) {
        state.brightness = 100;
      }
      state.on = true;
    } else if (func === 'off') {
      state.on = false;
    } else if (func === 'dim' || func === 'bright') {
      if (!state.on) {
        state.brightness = 100;
      }
      state.on = true;
      const delta = stepsToPercent(steps) * (func === 'dim' ? -1 : 1);
      state.brightness = clamp(Math.round((state.brightness ?? 100) + delta), 0, 100);
    }
    await this.publishModule(module);
  }

  async onXdim({ house, unit, level }) {
    // mochad: the extended code selects the unit alone, then ends the frame.
    this.selection.set(house, { units: new Set([unit]), afterFunction: true });
    const module = this.modules.get(`${house}${unit}`);
    if (!module || !LIGHT_TYPES.has(module.type)) {
      return;
    }
    const state = this.moduleStates.get(module.address);
    if (!state) {
      return;
    }
    state.on = level > 0;
    if (level > 0) {
      state.brightness = Math.round((level * 100) / XDIM_MAX);
    }
    await this.publishModule(module);
  }

  async onTransmitter(address, func) {
    const button = { on: BUTTON.ON, off: BUTTON.OFF, dim: BUTTON.DIM, bright: BUTTON.BRIGHT }[func];
    if (!button) {
      return;
    }
    if (!this.transmitters.has(address)) {
      this.transmitters.add(address);
      logger.info(`New X10 transmitter heard: ${address}`);
      await this.publishDiscovered();
    }
    const ids = transmitterIds(this.gladys, address);
    this.lastPress.set(ids.device, func);
    await this.press(ids.feature('button'), button);
    this.gladys.requestWidgetRefresh(WIDGET_KEY);
  }

  /**
   * mochad's record is coarser than ours (its "All lights off" also switches
   * the appliances off, a Dim does not end its selection): it only fills the
   * states we do not know yet.
   */
  async onStatusHouse({ house, units }) {
    for (const { unit, on } of units) {
      const module = this.modules.get(`${house}${unit}`);
      // A motion sensor's record is its last frame, maybe hours old.
      if (!module || module.type === 'motion') {
        continue;
      }
      const state = this.moduleStates.get(module.address);
      if (!state || state.on !== null) {
        continue;
      }
      state.on = on;
      if (on && LIGHT_TYPES.has(module.type)) {
        state.brightness = 100;
      }
      await this.publishModule(module);
    }
  }

  async onSecurity(event) {
    const { address, eightBit, sensor, model, received, fromStatus } = event;
    const ids = securityIds(this.gladys, address, eightBit);
    if (received && this.repeated(`sec:${address}:${JSON.stringify(event)}`)) {
      return;
    }
    if (!this.security.has(ids.device)) {
      this.security.set(ids.device, { address, eightBit, sensor, model });
      logger.info(`New X10 security device: ${sensor} ${model} ${address}`);
      await this.publishDiscovered();
    }
    const known = this.security.get(ids.device);
    if (known.sensor !== sensor) {
      return; // another kind of frame on a known address: not ours to guess
    }
    if (sensor === 'motion') {
      const entries = [];
      // The dump keeps the last frame: an old "alert" is not motion now.
      if (!fromStatus || !event.alert) {
        entries.push([ids.feature('motion'), event.alert ? 1 : 0]);
      }
      if (model !== 'SP554A') {
        entries.push([ids.feature('battery'), event.low ? 1 : 0]);
      }
      await this.push(entries);
    } else if (sensor === 'contact') {
      await this.push([
        [ids.feature('opening'), event.alert ? OPENING.OPEN : OPENING.CLOSED],
        [ids.feature('battery'), event.low ? 1 : 0],
        [ids.feature('tamper'), event.tamper ? 1 : 0],
      ]);
    } else if (!fromStatus) {
      await this.push([[ids.feature('key'), { text: KEY_NAMES[this.language][event.key] }]]);
      if (received) {
        await this.fire(TRIGGERS.SECURITY, {
          device: ids.device,
          device_name: this.deviceName(ids.device),
          key: event.key,
        });
      }
    }
  }

  async fire(key, data) {
    try {
      await this.gladys.publishSceneEvent(key, data);
    } catch (err) {
      this.problems.fail('scene', `Gladys refused the scene event ${key}: ${err.message}`);
    }
  }

  /** The name given in Gladys, else the published one. */
  deviceName(externalId) {
    const created = (this.gladys.devices ?? []).find((d) => d.external_id === externalId);
    return created?.name ?? this.devices().find((d) => d.external_id === externalId)?.name ?? '';
  }

  waitStatus(timeout) {
    return new Promise((resolve, reject) => {
      const waiter = () => {
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(() => {
        this.statusWaiters = this.statusWaiters.filter((entry) => entry !== waiter);
        reject(new Error('no status from mochad'));
      }, timeout);
      this.statusWaiters.push(waiter);
    });
  }

  // --- Commands from Gladys ------------------------------------------------------------

  moduleOf(device) {
    for (const module of this.modules.values()) {
      if (moduleIds(this.gladys, module.address).device === device.external_id) {
        return module;
      }
    }
    throw new ActionFailure(localized(ERRORS, 'unknownDevice'));
  }

  async setValue(device, feature, value) {
    const module = this.moduleOf(device);
    const key = feature.external_id.split(':').pop();
    const { house, unit, medium } = module;
    const state = this.moduleStates.get(module.address);
    const lines = [];
    if (key === 'switch' || key === 'light') {
      lines.push(onOffCommand(medium, house, unit, Number(value) >= 1));
    } else if (key === 'brightness' && dimmable(module)) {
      const target = clamp(Math.round(Number(value) || 0), 0, 100);
      if (target === 0) {
        lines.push(onOffCommand(medium, house, unit, false));
      } else if (module.type === 'xdim') {
        lines.push(xdimCommand(house, unit, Math.max(1, Math.round((target * XDIM_MAX) / 100))));
      } else {
        let current = state.on ? (state.brightness ?? 100) : null;
        if (current === null) {
          lines.push(onOffCommand(medium, house, unit, true));
          current = 100;
        }
        const steps = Math.round((Math.abs(target - current) * FULL_RANGE_STEPS) / 100);
        if (steps > 0) {
          lines.push(stepCommand(medium, house, unit, target < current ? 'dim' : 'bright', steps));
        }
      }
    } else {
      return;
    }
    if (lines.length === 0) {
      return;
    }
    await this.send(lines);
    logger.info(`Sent ${lines.join(' / ')}`);
  }

  async testConnection() {
    if (!this.config.host) {
      throw new ActionFailure(localized(ERRORS, 'noHost'));
    }
    const { host, port } = this.config;
    this.connection.retryNow();
    try {
      await this.connection.waitUp(ACTION_WAIT_MS);
    } catch {
      throw new ActionFailure(localized(ERRORS, 'unreachable', { host, port }));
    }
    await this.scan();
    if (this.config.invalid.length > 0) {
      throw new ActionFailure(
        localized(ERRORS, 'invalid', { entries: this.config.invalid.join(', ') }),
      );
    }
    return localized(REPORTS, 'connected', {
      host,
      port,
      modules: this.modules.size,
      sensors: this.security.size,
    });
  }

  /**
   * Any X10 command, for the scene action and the widget.
   * @param {{ address: string, command: string, protocol?: string, steps?, brightness? }} options
   * @returns {Promise<string>} the line sent
   */
  async sendCommand({ address, command, protocol, steps, brightness }) {
    const text = String(address ?? '').trim();
    const match = text.match(/^([a-p])(1[0-6]|[1-9])?$/i);
    if (!match) {
      throw new ActionFailure(localized(ERRORS, 'address', { address: text }));
    }
    const house = match[1].toUpperCase();
    const unit = match[2] ? Number(match[2]) : null;
    const medium = protocol === 'rf' ? 'rf' : 'pl';
    if (!COMMANDS.includes(command)) {
      throw new Error(`Unknown command: ${command}`);
    }
    if (medium === 'rf' && !['on', 'off', 'dim', 'bright'].includes(command)) {
      throw new ActionFailure(localized(ERRORS, 'rfCommand'));
    }
    let line;
    if (command.startsWith('all_')) {
      line = houseCommand(house, command);
    } else if (unit === null) {
      throw new ActionFailure(localized(ERRORS, 'unitNeeded'));
    } else if (command === 'on' || command === 'off') {
      line = onOffCommand(medium, house, unit, command === 'on');
    } else if (command === 'xdim') {
      const percent = clamp(Number(String(brightness ?? 100).replace(',', '.')) || 0, 0, 100);
      line = xdimCommand(house, unit, (percent * XDIM_MAX) / 100);
    } else {
      const count = clamp(Math.round(Number(steps) || 1), 1, DIM_STEPS);
      line = stepCommand(medium, house, unit, command, count);
    }
    await this.send([line]);
    logger.info(`Sent ${line}`);
    return line;
  }
}
