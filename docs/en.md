# Mochad (X10)

Control your X10 modules from Gladys and receive your X10 sensors and remotes, through
[mochad](https://sourceforge.net/projects/mochad/), the free daemon for the X10 **CM15A**, **CM15Pro**
and **CM19A** USB controllers. Lamp modules (on/off and brightness), appliance modules, Hawkeye motion
sensors, X10 security motion and door/window sensors (MS10A, DS10A, DS12A, SP554A), security remotes
(KR10A, KR15A, SH624) and any X10 remote or wall controller. Everything stays on your local network.

> **Developed without the hardware: feedback welcome.** The integration is covered by automated
> tests against a fake mochad that writes the line formats of the real one (formats taken from the
> mochad source code and its documentation), but it has not run against a real CM15A or CM19A yet.
> Tell us on the Gladys forum how it works with your modules.

## What you get

- **One Gladys device per X10 module you declare**: a switch for an appliance module, a light with
  its brightness for a lamp module, a motion sensor for a Hawkeye.
- **Security sensors and remotes discovered automatically**: as soon as an X10 security sensor
  transmits, it appears in the Discover tab: motion (with low battery), door/window (open or closed,
  low battery, tamper), security remote (last key pressed).
- **Remotes and wall controllers**: an X10 address heard on the radio or the power line that is not
  one of your modules appears as an "X10 remote" device whose button reports on, off, dim and bright.
- **A dashboard widget**: mochad online or not, the modules switched on, one row per device, and an
  "All lights off" button per house code.
- **Two scene triggers**: any X10 command received (filter by house code, unit, command), and a
  key of a security remote.
- **A scene action**: send any X10 command to any address.

## Requirements

- An X10 **CM15A**, **CM15Pro** (power line and radio) or **CM19A** (radio only) controller, plugged
  by USB into a computer of your network (a Raspberry Pi is enough).
- **mochad** installed and running on that computer. It listens on TCP port **1099**. Packages exist
  for several distributions, and ready-made Docker images too; the CM15A must not be claimed by
  another program at the same time.
- The computer running Gladys must reach that computer on port 1099 (same network, no firewall in
  between). mochad has no password: do not expose its port to the internet.

## Configuration

### Install mochad

Install mochad on the computer where the controller is plugged in, then check it answers: from
another computer, `nc <address> 1099` shows the X10 traffic. Press a button of an X10 remote: a
line such as `Rx RF HouseUnit: A1 Func: On` appears.

### Settings

In Gladys, open **Integrations → Mochad (X10)**, then fill in:

| Setting                        | Meaning                                                                    |
| ------------------------------ | -------------------------------------------------------------------------- |
| Address of the mochad computer | IP address or name of the computer running mochad.                         |
| Port                           | 1099 unless you changed it.                                                |
| X10 modules                    | One entry per module, separated by commas (see below).                     |
| Language of the names          | Names given to the new devices and features, and language of the messages. |

Each module entry is an **X10 address** (house code A to P, unit 1 to 16) followed by its **type**,
and `rf` when it must be reached by radio:

| Type               | Module                                                                           |
| ------------------ | -------------------------------------------------------------------------------- |
| `switch` (default) | Appliance module (AM466, AM486...): on/off.                                      |
| `light`            | Lamp module (LM465...): on/off and brightness, by relative dim/bright steps.     |
| `xdim`             | Lamp module with extended dimming (LM14A, two-way modules): absolute brightness. |
| `motion`           | Hawkeye motion sensor (MS14A, MS16A) sending standard codes.                     |

Example: `A1 light, A2 switch, B3 xdim, C1 switch rf, D5 motion`. Without `rf`, commands go
through the power line (CM15A). With a CM19A, add `rf` to every module. An entry that is not
understood is ignored, and the "Test the connection" action names it.

Then run **Test the connection**: it connects to mochad, reads the state it knows, and lists your
devices in the Discover tab.

### Add your devices

Open the **Discover** tab and add the devices you want. Security sensors and remotes appear there
once they have transmitted: open a door, walk in front of a sensor, press a key of the remote, then
refresh the list.

## Devices

### Appliance modules

A switch: on and off. X10 is a one-way protocol: Gladys shows the state the integration sent or
heard on the power line, not a confirmation from the module.

### Lamp modules

A light with its brightness (0 to 100 %). A `light` module is dimmed by relative steps (about 22 steps
from full to off): switched on from off, an X10 lamp module comes back at full brightness, then the
integration sends the steps toward the requested level. An `xdim` module receives the level itself
(64 levels). By radio (`rf`), only on and off.

### Motion sensors

A Hawkeye (`motion` type) sends "On" at the address set on it when it sees motion, and "Off" a
while later. An X10 security motion sensor (MS10A, SP554A) is discovered on its first frame: motion
detected or not, and low battery (MS10A).

### Door and window sensors

DS10A and DS12A: open or closed (Gladys stores 0 when open, 1 when closed), low battery, and tamper
(cover opened, DS12A).

### Security remotes and remotes

A security remote (KR10A, KR15A, SH624 console) shows its last key: arm (away or home), disarm,
lights on, lights off, panic. Any other X10 transmitter heard on an address that is not a declared
module (palm pad, mini controller, wall switch) is an "X10 remote" device: its button reports 7 (on),
8 (off), 9 (dim) or 10 (bright) at every press.

## Dashboard widget

The **X10** widget shows whether mochad is online, how many modules are switched on, one row per
device (state, brightness, open or closed, motion, low battery, last key) and an **All lights off**
button per house code of your lamp modules. Settings: the devices shown (by default, the devices you
added) and an option to hide the buttons.

## Scene triggers

- **X10 command received**: the controller received an X10 command (from a remote, a wall switch,
  a sensor or another controller). Optional filters: house code, unit, command. Variables: address,
  house code, unit, command, received by (`pl` or `rf`). The commands sent by Gladys itself do not
  trigger it.
- **X10 security remote pressed**: a key of a security remote. Optional filters: the remote, the
  key. Variables: device name, key.

## Scene actions

**Send an X10 command**: on, off, dim or brighten by steps (1 to 31), set the level of an extended
dim module (0 to 100 %), or all lights on, all lights off, all units off for a whole house code.
The address may be any module, declared or not (A1 to P16), or a house code alone (A to P) for the
"all" commands. Sent through the power line, or by radio for on, off, dim and bright.

## Scene examples

- A KR10A remote: "Disarm" disables your alarm scene, "Panic" switches on every light with
  "All lights on".
- A palm pad button on B1 switches a Gladys scene, without any X10 module at B1.
- A DS10A on the front door: when it opens at night, switch on the hall lamp.
- Leaving home: "All units off" on house code A.

## Troubleshooting

- **"mochad does not answer"**: check that mochad runs (`nc <address> 1099` from another computer),
  the address and the port. The integration retries on its own, more and more slowly up to once a
  minute.
- **A module does not react**: check its house code and unit (the dials on the module), and that the
  module and the CM15A are on the same electrical phase. Power line X10 is sensitive to noise.
- **A security sensor does not appear**: it must transmit once (open the door, walk by), and the
  controller must receive it: the CM15A and CM19A receive X10 security frames, not every other
  model.
- **The brightness drifts**: standard lamp modules only know relative steps; switch the lamp off then
  on to start again from full.

## Limits

- X10 is one-way: no module confirms a command, the states are those sent or heard.
- The brightness of a `light` module is an estimate built from the steps sent.
- A radio dim or bright from a remote is counted for a lamp through the CM15A repeater (the
  power line copy mochad sends); with a CM19A, it is not counted.
- A module switched while mochad was unreachable keeps its former state in Gladys until its next
  X10 event.
- Security sensors are discovered when they transmit, not before.
- Not affiliated with X10 or with the authors of mochad.
