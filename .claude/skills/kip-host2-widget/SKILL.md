---
name: kip-host2-widget
description: Apply KIP Host2 widget contract patterns for widget component changes, including runtime/options guards, stream observation structure, and transient signal state handling.
paths:
  - "src/app/widgets/**"
  - "src/app/kip-ui/widget-host/widget-host2/**"
  - "src/app/core/directives/widget-*.ts"
---

# KIP Host2 Widget

Use this skill when creating or modifying KIP Host2 widgets.
Rules live in `CLAUDE.md` and `.claude/rules/`; this skill adds implementation patterns.

Companion to `.claude/rules/widgets.md`.

## Use This Skill When

- Editing files under `src/app/widgets/` that implement widget behavior.
- Updating Host2 runtime/stream wiring in widget components.
- Changing widget path-driven observation behavior.

## Core Expectations

- Keep widget defaults complete in `DEFAULT_CONFIG`.
- Guard `runtime.options()` and optional path keys before observing streams.
- Register stream observations from effects that react to config, inside `untracked()`; keep the wiring in one place in the component.
- Use deterministic explicit-path stream wiring by default.
- For dynamic discovery, where path keys are not known ahead of time, configure a wildcard path (`self.propulsion.*`) and observe it like any other: the callback's second argument names each path found. Normalize discovered values into deterministic widget state.
- Read staleness (`update.staleness`) and Signal K metadata (`update.meta`) from the update, or the metadata as a signal with `streams.metaOf(key)` (zones, possible values); a widget does not call `DataService`.
- Return `false` from an `observe()` callback for a path the widget does not use, so its staleness does not count toward the host's stale card.
- A widget with several paths marks one stale reading itself: show `shownValue(update)` and put `[kipStale]="update.staleness"` on the element that shows it, `kipStaleGroup` on a container of several readings (`widget-kit/stale/`). A single-path widget does nothing: the host marks its card.
- Keep transient UI state in signals; do not mutate merged config objects.
- Use existing units/formatting services instead of hardcoded conversions.

## Avoid

- Reintroducing legacy base-widget inheritance patterns.
- Registering `streams.observe(...)` from lifecycle hooks or scattering it across the component.
- Using a wildcard path as a generic replacement for deterministic explicit-path stream patterns.
- Adding widget-local logic that bypasses existing runtime/stream directives.
- Writing widget-local title, text-fitting, animation or colour code when a shared building block exists (see `docs/widget-styling.md`).

## References

- `.claude/rules/widgets.md`
- `docs/architecture.md`
