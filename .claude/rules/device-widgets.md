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

- A family identifies devices either by id, or by id + source (source-aware) when the same id can come from several sources. The family's choice is deliberate; do not change it as a side effect.
- Source-aware families keep the source through the whole flow and show the same id from two sources as two devices. If data arrives before the config, re-map it once the selected devices are known.

## Config

- Device selection is `trackedDevices` (`{ id, source, key }`); empty means "show every discovered device". Older saved configs are read and normalized, never rejected.
- One complete `DEFAULT_CONFIG` and one normalization step per widget.
- Layout choices are widget options; the options are defined in the shared config types.

## Data flow

- Discover devices with a wildcard path on the family root (from the shared family descriptor) in `DEFAULT_CONFIG.paths`, observed through `WidgetStreamsDirective`: the known paths arrive before `observe()` returns, then each update, raw (no sampling or unit conversion).
- Parse paths strictly into device + metric; ignore what does not match. Apply values through typed code, not loose property tables.
- Paint the initial snapshot at once, then batch live updates with the shared batch window.
- Keep the layers apart: raw snapshots → visible devices → view models → template. Templates render view models only. Combined severity is computed in the view model from per-metric states.
- Ratings, ranges, names and zones come from `update.meta` (a metadata change arrives as an update of the path) and go through the shared metadata helper.

## Rendering and colours

- Each widget keeps its own component, template, styles, types and spec.
- Colours come from theme roles and the shared colour and zone helpers, honouring `ignoreZones`. No hex values.
- Effects that render read every signal they depend on before any early return.

## History

- History capture belongs to dashboard sync and the plugin series API, never to the widget or the history dialog. The family descriptor tells history which roots and expansion to use.

## Setup UI

- Device pickers use the shared discovery, list devices with their sources, refresh when a source appears, save `{ id, source, key }` and keep object comparison for selections.

## Tests

- Each family tests: discovery and subscription, initial paint and batching, device selection and its "show all" fallback, view models and layout choice, data arriving before the view or the config.
- Source-aware families also test two sources for one id. Any family-specific parsing exception has its own regression test.
