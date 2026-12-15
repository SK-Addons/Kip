---
paths:
  - "src/app/widgets/widget-bms/**"
  - "src/app/widgets/widget-solar-charger/**"
  - "src/app/widgets/widget-charger/**"
  - "src/app/widgets/widget-inverter/**"
  - "src/app/widgets/widget-alternator/**"
  - "src/app/widgets/widget-ac/**"
  - "src/app/widgets/shared/electrical-*"
  - "src/app/widgets/shared/_electrical-modern.scss"
  - "src/app/widget-config/electrical-family-setup/**"
  - "src/app/widget-config/bms-bank-setup/**"
  - "src/app/widget-config/solar-charger-setup/**"
  - "src/app/core/contracts/electrical-*.ts"
---

# Electrical widget rules

Applies to the electrical family: Battery Monitor (`widget-bms`), Solar, Charger, Inverter, AC Monitor, Alternator, and any new electrical widget. These rules narrow `.claude/rules/widgets.md`.

## Families and device identity

| Family | Root path | Identity | Layouts (`runtime.options()`) |
|---|---|---|---|
| BMS | `self.electrical.batteries` | battery id (+ banks) | `bmsLayout`: rows / rings |
| Solar | `self.electrical.solar` | source-aware `deviceKey` | `solarLayout`: flow / arc |
| Charger | `self.electrical.chargers` | source-aware `deviceKey` | `chargerLayout`: rows / cards |
| Inverter | `self.electrical.inverters` | id | `inverterLayout`: flow / rows |
| AC | `self.electrical.ac` | id | `acLayout`: rows / cards / compact |
| Alternator | `self.electrical.alternators` | source-aware `deviceKey` | legacy SVG card (`cardMode`), not listed in the widget list |

- Source-aware families keep `source` and `deviceKey` through parse → snapshot → visible keys → view model. The same id from two sources renders as two units, and the title may show the source to tell them apart. When data arrives before the config, re-project plain-id snapshots onto `deviceKey` entries once `trackedDevices` is known (`reprojectSnapshotsToDeviceKeys`).
- Id families (BMS, Inverter, AC) join by id only. Do not add source handling to them without a deliberate change to the family.
- Alternator is the last widget on the old SVG card model. Bringing it back should follow the modern families (HTML layouts, view models), not the other way round.

## Config

- Config shapes come from `widgets-interface.ts` and `core/contracts/electrical-*.contract.ts`; do not create widget-local variants of a shared contract.
- Selection is `trackedDevices` (`{ id, source, key }`), empty meaning "show all discovered". Id families may reduce it to ids at runtime; the saved config keeps `trackedDevices`.
- Do not bring back `trackedIds` (in config), `solarOptionsById`, `alternatorOptionsById`, `cardMode.enabled` or a `card` display mode.
- One complete `DEFAULT_CONFIG` per widget. Normalize the config in one place per widget (`applyConfig` / `resolve<Family>Config`), tolerant of older saved configs (BMS banks from legacy `banks` and `groups`).

## Data flow

- Subscribe to the family root with `DataService.subscribePathTreeWithInitial('<root>.*')`. New code takes the root from `getElectricalWidgetFamilyDescriptor()` (`electrical-widget-family.contract.ts`); AC and Inverter still hard-code theirs.
- Parse paths strictly: `<root>.<id>.<metric...>`; ignore anything else. Root-only paths carry no metric and are not values (Solar setup discovery may list them, but discovery is not the runtime parser).
- Keep a typed parse + apply pair (`parsePath` / `applyValue`, or `parseBatteryPath` / `applyBatteryValue`). No loose property tables.
- Updates: hold the initial snapshot, paint the first batch at once, then batch live updates with `PATH_BATCH_WINDOW_MS` (500 ms), the same window in every family.
- Signal layering: discovered ids → tracked selection → raw snapshot map → visible keys/units → colours → view models. The template renders view models (`modernItems`, `views`, `displayModels`), never the raw snapshot map.
- Keep per-metric state fields from Signal K; derive the combined severity in the view model, not in the snapshot.
- Ratings, ranges, names and zone bands from Signal K metadata go through `ElectricalMeta`; formatting through `electrical-format.ts`.

## Rendering

- Each widget keeps its own component, template, SCSS, types file and spec. Shared helpers (`electrical-format`, `electrical-meta`, `charge-stage`, `_electrical-modern.scss`) are fine as long as parsing and rendering stay per family. No shared electrical renderer; do not bring back `widget-electrical-family`.
- Colours from `controlColors()` and theme variables, zone colours through the zone helpers with `ignoreZones`. No hex values.
- Effects that render read every signal they depend on before any early return.

## History

- History capture belongs to dashboard sync and the KIP series API, not to the widget or the history dialog. The family descriptor sets history roots and expansion.
- `electrical-history-chart.contract.ts` covers chart display only (metric → axis, axis order, path → metric). Layout options do not change series ownership.

## Setup UI

- `electrical-family-setup` edits `trackedDevices`, discovers devices with their sources from the `DataService` path cache, refreshes when a known path gains a source, normalizes values to `{ id, source, key }` and keeps `compareWith` for object selection.

## Tests (each family)

- Root subscription, initial paint, live batching.
- `trackedDevices` filtering and fallback to all discovered units when it is empty.
- View-model derivation and layout selection.
- Data arriving after the view is ready.
- Source-aware families: same id from two sources → two units, source labels, re-projection when config arrives after data.
- Setup UI: source refresh and `{ id, source, key }` normalization on reopen and submit.
- Any family-specific parsing exception (Solar positional ids, BMS banks, Inverter reading the charger tree and PV) has a direct regression test.
