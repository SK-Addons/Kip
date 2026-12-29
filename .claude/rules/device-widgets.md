---
paths:
  - "src/app/widgets/bms/**"
  - "src/app/widgets/solar-charger/**"
  - "src/app/widgets/charger/**"
  - "src/app/widgets/inverter/**"
  - "src/app/widgets/alternator/**"
  - "src/app/widgets/ac/**"
  - "src/app/widgets/engine/**"
  - "src/app/widgets/tanks/**"
  - "src/app/widget-kit/devices/**"
  - "src/app/widget-kit/options/devices-option/**"
  - "src/app/core/utils/tracked-devices.util*.ts"
  - "src/app/core/contracts/electrical-*.ts"
---

# Device widget rules

Device widgets show a set of devices discovered under a Signal K root (batteries, solar, chargers, inverters, AC, alternators, engines, tanks). They are built on one shared framework: shared contracts, shared setup, shared helpers. Each widget keeps its own rendering. The code is the reference for names and details.

## Shared framework first

- Before writing family-specific code, look for the shared piece: config contracts (`widgets-interface.ts`, `core/contracts/electrical-*`), the family descriptor (electrical families, for history), the shared device picker (`kind: 'devices'`), and the helpers in `widget-kit/devices/` (readings, formatting, scales, layout styles).
- When two families need the same behaviour, move it into the shared framework instead of copying it.
- Shared code must not erase family-specific parsing, rendering or tests. No shared "renderer" that draws every family.

## Device identity

- A device is identified by its id under the family root. Its data comes from the widget's one source: two sources publishing the same id are one device, and choosing between them is done in Signal K (source priority). Do not build per-source devices: the data flow has no source to key them on.

## Config

- Device selection is `trackedDevices`, one `{ id }` per device; empty means every discovered device. Group members are device ids. Read a selection with `trackedDeviceIds()` and members with `normalizeMemberIds()` (`core/utils/tracked-devices.util.ts`), never the saved array itself: a saved config can hold other forms.

## Data flow

- To get the devices and their readings, `deviceReadings()` (`widget-kit/devices/`), with one line per metric the widget shows. Charger is the model; Engine shows names, dial scales and zones from Signal K's metadata, Tanks a device id of two parts, Inverter discovery paths beside its devices, and AC lines that devices name differently. For a scale that follows the highest value seen, `highestSeen()`; for a bar, `<level-bar>` with `ratingOf()` and `barFill()`; for a power, `powerOf()`, the one sent, else volts times amps; for a device of several AC lines, `ac-lines.ts` (total, average voltage, busiest line). `deviceReadings()` does the discovery, parsing, units, zone states, metadata (`displayName`, `range`, `zones` of the reading), staleness and selection: a device widget does not call `observe()`.
- The discovery path is a wildcard on the family root, in the widget's `PATHS`, built with `deviceDiscoveryPath()`.
- Keep the layers apart: devices with their readings → view models → template. Templates render view models only. Combined severity is computed in the view model from per-metric states.
- Stale readings: the readings of `deviceReadings()` carry their staleness to `<widget-value>` and `[kipStale]`; each device's row, column or card is a `kipStaleGroup`.

## History

- The descriptor of an electrical family tells history how to expand it; its metrics are in `ELECTRICAL_METRICS` (`kip-plugin/src/kip-series-contract.ts`), for the app and the plugin. Engine and Tanks have neither.

## Setup UI

- Device pickers are options of kind `devices`: they use the shared discovery, list each device once by id (no sources), save `{ id }` and compare selections by id. The option names the device (`noun`), for the line under the chips that says what the widget shows.

## Tests

- Each family tests: discovery and subscription, initial paint, device selection and its "show all" fallback, view models and layout choice, stale data. `device-readings.spec.ts` covers data that comes before the selection.
- Any family-specific parsing exception has its own regression test.
