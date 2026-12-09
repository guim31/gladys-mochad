# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.0.0] - 2026-12-09

### Added

- X10 modules through mochad (CM15A, CM15Pro, CM19A), declared in one
  configuration field: appliance modules (on/off), lamp modules (on/off and
  brightness, by relative steps or extended preset dim), Hawkeye motion
  sensors, by power line or radio.
- States read from the X10 traffic mochad reports, including the commands of
  remotes, wall controllers and other programs.
- X10 security devices discovered when they transmit: MS10A and SP554A motion
  sensors, DS10A and DS12A door/window sensors (open/closed, low battery,
  tamper), KR10A, KR15A and SH624 security remotes.
- Remotes and wall controllers on undeclared addresses, as devices with a
  button (on, off, dim, bright).
- Scene triggers "X10 command received" and "X10 security remote pressed", and
  the scene action "Send an X10 command".
- The "X10" dashboard widget, with "All lights off" buttons per house code.
- A "Test the connection" action, automatic reconnection to mochad,
  documentation in English, French, German and Spanish.

[Unreleased]: https://github.com/guim31/gladys-mochad/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/guim31/gladys-mochad/releases/tag/v1.0.0
