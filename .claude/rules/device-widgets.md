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
  - "src/app/widget-config/electrical-family-setup/**"
  - "src/app/widget-config/bms-bank-setup/**"
  - "src/app/widget-config/solar-charger-setup/**"
  - "src/app/core/contracts/electrical-*.ts"
---

# Device widget rules

Device widgets show a set of devices discovered under a Signal K root (batteries, solar, chargers, inverters, AC, alternators, engines, tanks). They are built on one shared framework: shared contracts, shared setup, shared helpers. Each widget keeps its own rendering. These rules narrow `.claude/rules/widgets.md`; the code is the reference for names and details.

## Shared framework first

- Before writing family-specific code, look for the shared piece: config contracts (`widgets-interface.ts`, `core/contracts/electrical-*`), the family descriptor, the shared device setup UI, and the helpers in `widget-kit/devices/` (formatting, Signal K metadata, colours, layout styles).
- When two families need the same behaviour, move it into the shared framework instead of copying it.
- Shared code must not erase family-specific parsing, rendering or tests. No shared "renderer" that draws every family.

## Device identity

- A device is identified by its id under the family root. Its data comes from the widget's one source (see `docs/architecture.md`, Widgets, Sources): two sources publishing the same id are one device, and choosing between them is done in Signal K (source priority). Do not build per-source devices: the data flow has no source to key them on.
- If data arrives before the config, re-map it once the selected devices are known.

## Config

- Device selection is `trackedDevices`, one `{ id }` per device; empty means "show every discovered device". Group members are device ids. Read saved selections and groups through `normalizeTrackedDevices()` / `normalizeMemberIds()` (`core/utils/tracked-devices.util.ts`): KIP 4.8 saved `{ id, source, key }` per source and `<id>||<source>` members; the v13 config upgrade reduces them, and the helpers still read them.
- One complete `DEFAULT_CONFIG` and one normalization step per widget.
- Layout choices are widget options; the options are defined in the shared config types.

## Data flow

- Discover devices with a wildcard path on the family root (from the shared family descriptor) in `DEFAULT_CONFIG.paths`, built with `deviceDiscoveryPath()`, observed through `WidgetDataDirective`.
- Parse paths strictly into device + metric; ignore what does not match. Apply values through typed code, not loose property tables.
- The directive paces the data: the known paths arrive before `observe()` returns (one first paint), then each path's latest update at most once per the path's `sampleTime` (500 ms by default), without unit conversion. Apply each update as it comes; a widget keeps no queue or timer of its own.
- Keep the layers apart: raw snapshots → visible devices → view models → template. Templates render view models only. Combined severity is computed in the view model from per-metric states.
- Ratings, ranges, names and zones come from `update.meta` (a metadata change arrives as an update of the path) and go through the shared metadata helper.
- Stale readings: apply `shownValue(update)` (the last good value while stale) and keep the staleness per metric in the snapshot with `withStaleness()`; the view model carries it, the template marks the reading with `[kipStale]` and the device row or card with `kipStaleGroup` (`widget-kit/stale/`). A value worked out from another (a volume from a level, a total from its members) is as stale as its source. Engine and Tanks are the models.

## Rendering and colours

- Each widget keeps its own component, template, styles, types and spec.
- Colours come from theme roles and the shared colour and zone helpers, honouring `ignoreZones`. No hex values.
- Effects that render read every signal they depend on before any early return.

## History

- History capture belongs to dashboard sync and the plugin series API, never to the widget or the history dialog. The family descriptor tells history which roots and expansion to use.

## Setup UI

- Device pickers use the shared discovery, list each device once by id (no sources), save `{ id }` and compare selections by id.

## Tests

- Each family tests: discovery and subscription, initial paint, device selection and its "show all" fallback, view models and layout choice, data arriving before the view or the config.
- Any family-specific parsing exception has its own regression test.
