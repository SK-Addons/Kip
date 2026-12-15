---
paths:
  - "src/app/widgets/**"
  - "src/app/core/components/widget-host2/**"
  - "src/app/core/directives/widget-*.ts"
  - "tools/schematics/**"
---

# Widget rules (Host2)

Implementation patterns: skill `kip-host2-widget`. New widgets: skill `kip-widget-creation`. Device widgets (electrical, engine, tanks) also follow `.claude/rules/device-widgets.md`.

## Contract

- Every widget is a Host2 widget: the host gives it config through `WidgetRuntimeDirective` (`runtime.options()`). No widget base class.
- Data comes from the smallest fitting source: `WidgetStreamsDirective` for configured paths (the default); `DataService` tree subscriptions only for wildcard discovery when paths are not known ahead; a domain service when one owns the data (datasets, AIS, notifications, timers).
- A static, complete `DEFAULT_CONFIG` declares every config key the widget uses. The options dialog only shows controls for keys that exist in the config, so a missing key means a missing option.

## Behaviour

- Guard `runtime.options()` and optional path keys before using them.
- Observe streams from effects that react to config, inside `untracked()`, never from lifecycle hooks. Keep the wiring in one place in the component.
- Transient UI state in signals; never mutate the merged config object.
- Units and number formatting through `UnitsService` and the existing format helpers, not hand-written conversions.
- Widgets that keep chart or trend datasets use the orchestrator's sync helpers; the widget UUID owns its datasets and must stay stable.

## Rendering

- Widgets render in HTML with the shared building blocks: the KIP widget title, the fit-text component for single readings, the shared text and tween utilities, and the shared SCSS partials in `widgets/shared/`. Reuse them before writing widget-local equivalents.
- Colours come from theme roles through the shared colour helpers (base, dim and zone-aware variants); no hex values. Zone colours map to alarm/warn/normal roles and respect `ignoreZones` when the widget supports it.

## Registration and tests

- The entry in `widget.service.ts` (lazy-loaded component, icon in `src/assets/svg/icons.svg`, description, category) matches the widget.
- Tests go past "it creates": cover path/config handling and at least one domain behaviour.
