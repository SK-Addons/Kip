---
paths:
  - "src/app/widgets/**"
  - "src/app/core/components/widget-host2/**"
  - "src/app/core/directives/widget-*.ts"
  - "tools/schematics/**"
---

# Widget rules (Host2)

Implementation patterns and examples: skill `kip-host2-widget`. New widgets: skill `kip-widget-creation`.

- Every widget is a Host2 widget: it injects `WidgetRuntimeDirective` and `WidgetStreamsDirective` and reads config from `runtime.options()`. No widget base class.
- `DEFAULT_CONFIG` is complete and explicit: path keys, `convertUnitTo`, sample time, widget options.
- Guard `runtime.options()` and optional path keys before observing streams.
- Register all `streams.observe(...)` calls in one effect, inside one `untracked()` block. Do not scatter them across lifecycle hooks.
- Explicit-path streams by default. `DataService.subscribePathTree*()` only for wildcard discovery when path keys are not known ahead (electrical, engine, tanks), and normalize what it finds into deterministic signal state.
- Transient UI state in signals; never mutate the merged config object.
- Units and formatting through `UnitsService` and the existing format helpers, not hand-written conversions.
- Colours from theme roles (`controlColors()`, theme CSS variables); no hex values. Zone colours map to alarm/warn/normal roles and respect `ignoreZones` when the widget supports it.
- Widgets that keep chart or trend datasets use the orchestrator sync helpers (`syncDataChartDataset`, `syncNumericMiniChartDataset`, `syncWindTrendsDatasets`); the widget UUID owns its datasets and must stay stable.
- Registering a widget: the entry in `widget.service.ts` (component, icon in `src/assets/svg/icons.svg`, description, category) matches the widget.
- Tests go past "it creates": cover path/config handling and at least one domain behaviour.
