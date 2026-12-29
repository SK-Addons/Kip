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
  - "src/app/core/contracts/electrical-*.ts"
---

# Device widget rules

Device widgets show a set of devices discovered under a Signal K root (batteries, solar, chargers, inverters, AC, alternators, engines, tanks). They are built on one shared framework: shared contracts, shared setup, shared helpers. Each widget keeps its own rendering. These rules narrow `.claude/rules/widgets.md`; the code is the reference for names and details.

## Shared framework first

- Before writing family-specific code, look for the shared piece: config contracts (`widgets-interface.ts`, `core/contracts/electrical-*`), the family descriptor, the shared device picker (`kind: 'devices'`), and the helpers in `widget-kit/devices/` (readings, formatting, scales, layout styles).
- When two families need the same behaviour, move it into the shared framework instead of copying it.
- Shared code must not erase family-specific parsing, rendering or tests. No shared "renderer" that draws every family.

## Device identity

- A device is identified by its id under the family root. Its data comes from the widget's one source (see `docs/architecture.md`, Widgets, Sources): two sources publishing the same id are one device, and choosing between them is done in Signal K (source priority). Do not build per-source devices: the data flow has no source to key them on.
- If data arrives before the config, re-map it once the selected devices are known.

## Config

- Device selection is `trackedDevices`, one `{ id }` per device; empty means "show every discovered device". Group members are device ids. Read saved selections and groups through `normalizeTrackedDevices()` / `normalizeMemberIds()` (`core/utils/tracked-devices.util.ts`): KIP 4.8 saved `{ id, source, key }` per source and `<id>||<source>` members; the v13 config upgrade reduces them, and the helpers still read them.
- One normalization step per widget.
- Layout choices are widget options; the options are defined in the shared config types.

## Data flow

- To get the devices and their readings, `deviceReadings()` (`widget-kit/devices/`), with one line per metric the widget shows. Charger is the model; Engine shows names, dial scales and zones from Signal K's metadata, Tanks a device id of two parts, Inverter a second discovery path, and AC lines that devices name differently. For a scale that follows the highest value seen, `highestSeen()`; for a bar's rating and zones, `ratingOf()` and `zoneBands()`; for a device of several AC lines, `ac-lines.ts` (total, average voltage, busiest line). `deviceReadings()` does the discovery, parsing, units, zone states, metadata (`displayName`, `range`, `zones` of the reading), staleness and selection of the points below, which hold for the widgets that still use `observe()`.
- Discover devices with a wildcard path on the family root of the family descriptor, in `PATHS`, built with `deviceDiscoveryPath()`, observed through `WidgetDataDirective`.
- Parse paths strictly into device + metric; ignore what does not match. Apply values through typed code, not loose property tables.
- The directive paces the data: the known paths arrive before `observe()` returns (one first paint), then each path's latest update at most once per the path's `sampleTime` (500 ms by default), without unit conversion. Apply each update as it comes; a widget keeps no queue or timer of its own.
- Keep the layers apart: raw snapshots → visible devices → view models → template. Templates render view models only. Combined severity is computed in the view model from per-metric states.
- Stale readings (`.claude/rules/widgets.md`, Stale data): the readings of `deviceReadings()` carry their staleness to `<widget-value>` and `[kipStale]`; each device's row, column or card is a `kipStaleGroup`.

## Rendering

- Effects that render read every signal they depend on before any early return.

## History

- The family descriptor tells history which roots and expansion to use.

## Setup UI

- Device pickers are options of kind `devices`: they use the shared discovery, list each device once by id (no sources), save `{ id }` and compare selections by id. The option names the device (`noun`), for the line under the chips that says what the widget shows.

## Tests

- Each family tests: discovery and subscription, initial paint, device selection and its "show all" fallback, view models and layout choice, data arriving before the view or the config.
- Any family-specific parsing exception has its own regression test.
