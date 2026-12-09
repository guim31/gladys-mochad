# Mochad (X10) for Gladys Assistant

A [Gladys Assistant](https://gladysassistant.com) external integration for **X10** home automation
through [mochad](https://sourceforge.net/projects/mochad/), the TCP gateway daemon for the X10
CM15A, CM15Pro and CM19A USB controllers. It is the Gladys counterpart of the Home Assistant
`mochad` integration, with the security sensors and remotes on top.

> **Developed without the hardware: feedback welcome.** The integration is tested against a fake
> mochad that writes the line formats of the real one (formats read in the mochad source), not
> against a real CM15A or CM19A yet. Please report how it works with your modules on the Gladys
> forum or in an issue.

## What it does

- **X10 modules** declared in the configuration (`A1 light, A2 switch, B3 xdim, C1 switch rf`):
  appliance modules (on/off), lamp modules (on/off and brightness, by relative steps or by the
  extended preset dim), Hawkeye motion sensors (MS14A, MS16A). Commands go through the power line or
  by radio.
- **States from the X10 traffic**: the integration follows every line mochad writes (what the
  controller receives and what it sends, for Gladys or for another program), with the X10 address
  selection rules, so a module switched by a remote or a wall controller shows its new state.
- **X10 security devices discovered on reception**: MS10A and SP554A motion sensors (motion, low
  battery), DS10A and DS12A door/window sensors (open/closed, low battery, tamper), KR10A, KR15A and
  SH624 security remotes (last key).
- **Remotes and wall controllers** on addresses that are not modules: one device per address with a
  button reporting on, off, dim and bright.
- **Scenes**: a trigger on any X10 command received (house code, unit, command), a trigger on a
  security remote key, and an action sending any X10 command to any address.
- **A dashboard widget**: mochad online, modules on, one row per device, "All lights off" buttons.
- Automatic reconnection to mochad, a "Test the connection" action, documentation in English,
  French, German and Spanish.

## Requirements

- Gladys Assistant **5.1.0** or later.
- mochad running on a computer of the local network, with a CM15A, CM15Pro or CM19A plugged in, and
  its TCP port 1099 reachable from Gladys. mochad has no authentication: keep that port on the
  local network.

## Installation

In Gladys, open **Integrations → Install from GitHub** and enter
`https://github.com/guim31/gladys-mochad`. Then fill in the address of the mochad computer and the
list of your modules, run **Test the connection**, and add your devices from the **Discover** tab.
The full guide: [docs/en.md](docs/en.md) ([français](docs/fr.md), [Deutsch](docs/de.md),
[español](docs/es.md)).

## Limits

- X10 is one-way: modules never confirm a command. The states shown are the ones sent or heard on
  the line, and the brightness of a standard lamp module is an estimate from the steps sent (22 steps
  from full to off, the X10 figure; Home Assistant assumes 31).
- The extended preset dim (`xdim`) uses 64 levels (0 to 63), the X10 extended code; modules that do
  not support it ignore it.
- Radio modules (`rf`) only get on and off: X10 radio has no addressed dim level.
- A module switched while mochad was unreachable keeps its former state until its next X10 event
  (mochad's own record is too coarse to overwrite a known state).
- Security sensors appear once they have transmitted.

## Development

```bash
npm ci
npm run format:check && npm run lint && npm test
npx -y github:GladysAssistant/integration-store --skip-image-check .
```

The tests run the integration against the SDK's fake Gladys and a fake mochad on the loopback
interface (`test/helpers/fakeMochad.js`), including disconnections and reconnections.

## Credits

- [mochad](https://sourceforge.net/projects/mochad/) by Brian Uechi (GPL-3.0): the protocol formats
  were read in its source code and documentation; the sample session of its README is reused as a
  test fixture. No mochad code is included.
- The Home Assistant [`mochad` integration](https://www.home-assistant.io/integrations/mochad/)
  (Apache-2.0) and [pymochad](https://github.com/mtreinish/pymochad) (Apache-2.0) by Matthew
  Treinish, for the module model (comm type, brightness levels).

- Cover: the X10 logo, redrawn from the one of [x10.com](https://www.x10.com/), the trademark of
  its owner.

Not affiliated with X10 or with the authors of mochad.

## License

[Apache-2.0](LICENSE)
