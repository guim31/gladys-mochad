// -----------------------------------------------------------------------------
// Scene actions (manifest `scene_actions`, Gladys 5.1+).
//
// - send_command: any X10 command, to any address, declared as a module or
//   not: what the device features cannot do (a whole house code switched
//   off, a few dim steps on a standard lamp module, a module not declared).
// -----------------------------------------------------------------------------

export const SCENE_ACTIONS = {
  async send_command(hub, { fields }) {
    await hub.sendCommand({
      address: fields?.address,
      command: fields?.command,
      protocol: fields?.protocol,
      steps: fields?.steps,
      brightness: fields?.brightness,
    });
    return {};
  },
};
