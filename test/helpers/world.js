// -----------------------------------------------------------------------------
// A complete test world: the SDK's fake Gladys, a fake mochad on the loopback
// interface (test/helpers/fakeMochad.js), a manual clock, and the integration
// wired on top through registerHandlers.
// -----------------------------------------------------------------------------

import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers } from '../../src/app.js';
import { createFakeMochad } from './fakeMochad.js';

process.env.LOG_LEVEL ??= 'silent';

export const MODULES = 'A1 light, A2 switch, B3 xdim, C1 switch rf, C2 light rf, D5 motion';

export const TIMINGS = { connectTimeout: 500, retryBase: 20, retryMax: 80 };

/** A manual clock. */
export function createClock(start = 1_765_000_000_000) {
  const clock = {
    time: start,
    now: () => clock.time,
    advance(ms) {
      clock.time += ms;
    },
  };
  return clock;
}

/** Waits until `check()` is true (lines travel through a real socket). */
export async function until(check, timeout = 2000) {
  const start = Date.now();
  while (!(await check())) {
    if (Date.now() - start > timeout) {
      throw new Error('condition not met in time');
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

/**
 * @param {object} [options]
 * @param {object} [options.config] extra raw integration config
 * @param {Array} [options.devices] devices already created in Gladys
 * @param {boolean} [options.connect]
 * @param {boolean} [options.mochad] false: no fake mochad (nothing listens)
 */
export async function createWorld({
  config = {},
  devices = [],
  connect = true,
  mochad: withMochad = true,
} = {}) {
  const mochad = withMochad ? await createFakeMochad() : null;
  const gladys = createFakeGladys({
    config: {
      host: '127.0.0.1',
      port: mochad?.port ?? 9,
      modules: MODULES,
      ...config,
    },
    devices,
  });
  const clock = createClock();
  const app = registerHandlers(gladys, { timers: false, now: clock.now, timings: TIMINGS });
  const world = { gladys, fake: gladys.fake, app, hub: app.hub, mochad, clock };
  world.stop = async () => {
    app.stop();
    await mochad?.stop().catch(() => {});
  };
  if (connect) {
    await gladys.connect();
    await app.ready;
    if (mochad && gladys.config.host === '127.0.0.1') {
      await settleWorld(world);
    }
  }
  return world;
}

/** Waits for the connection, then for the lines already sent to be handled. */
export async function settleWorld(world) {
  await until(() => world.hub.connected);
  // The status dump follows every connection: wait for its end.
  await until(() => world.fake.connectionStatus?.connected === true);
  await new Promise((resolve) => setTimeout(resolve, 30));
  await world.hub.running;
}

/** Lets the lines in flight reach the hub and be handled. */
export async function flush(world) {
  await new Promise((resolve) => setTimeout(resolve, 30));
  await world.hub.running;
}

export const discovered = (world, name) =>
  world.fake.discoveredDevices.find((device) => device.name === name);

export const byId = (world, suffix) =>
  world.fake.discoveredDevices.find((device) => device.external_id.endsWith(suffix));

/** Create a discovered device in Gladys, as the user would. */
export async function create(world, device) {
  if (!device) {
    throw new Error('No such discovered device');
  }
  await world.fake.deviceCreated(device);
  return device;
}

export const featureOf = (device, key) =>
  device.features.find((entry) => entry.external_id.endsWith(`:${key}`));

/** The last state published for a feature of a device. */
export const state = (world, device, key) =>
  world.fake.lastState(featureOf(device, key).external_id);

/** Scene events fired with a key. */
export const events = (world, key) =>
  world.fake.sceneEvents.filter((event) => event.key === key).map((event) => event.data);
