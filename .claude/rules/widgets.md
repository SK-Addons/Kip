---
paths:
  - "src/app/widgets/**"
  - "src/app/widget-kit/**"
  - "src/app/kip-ui/widget-host/widget-host2/**"
  - "src/app/kip-ui/widget-host/group-widget/**"
  - "src/app/core/widget/**"
  - "tools/schematics/**"
---

# Widget rules (Host2)

To create a widget: skill `kip-widget-creation`. To add a piece to the kit: skill `kip-widget-kit-piece`.

## Contract

- Every widget is a Host2 widget: its component reads its config with `widgetConfig(DEFAULT_CONFIG)`, which gives it the saved values with the defaults, typed. No widget base class. `WidgetHost2Component` and `GroupWidgetComponent` extend gridstack's `BaseWidget`; that is expected.
- Data comes from `WidgetDataDirective` for every configured path. To show the value of an exact path, `reading(key)`, in a field of the component: a signal of the value in its unit, zone state, zones and staleness (`Reading`), with no `effect` nor callback. For what needs each update (a history), or a wildcard path (`self.propulsion.*` for discovery when paths are not known ahead): `observe(key, (update, path) => …)`. Each update carries the value, zone state, staleness (`update.staleness`) and Signal K metadata (`update.meta`; `metaOf(key)` gives it as a signal, for what a reading does not carry: possible values, `supportsPut`), so a widget does not call `DataService`. A domain service only when one owns the data (AIS, notifications, timers); a chart reads its dataset with `observeDataset()` on the same directive, so its staleness counts too.
- Stale data (how it works: `docs/architecture.md`, Stale data; its look: `docs/widget-styling.md`, Stale data):
  - All of a widget's data stale: the host shows it on the card, in place of the masks inside. A widget with one path marks its reading all the same (below): shown inside another widget (`<widget-embedded>`), it has no card mask. One with controls does not: it is never inside another.
  - Some readings stale: `<widget-value>` and the gauges mask themselves. Elsewhere, put `[kipStale]="reading()"` on the element that shows the reading; with `observe()`, show the last good value (`shownValue(update)`) and give it `update.staleness`. Put `kipStaleGroup` on each container of several readings (a device row, an engine column), so one mask shows when they are all stale. Readings join their group through DI: a reading in an `ng-template` rendered by `ngTemplateOutlet` outside its group joins it only when the outlet gets the group's `injector`. Where no group can reach (the cells of a Material table are templates), compute "all stale" in the model: then only the outer element gets `[kipStale]`, not its readings. The mask covers HTML elements only: an SVG that mixes several readings sits in one element with `[kipStale]`, stale as soon as one of them is (Pitch & Heel).
  - On a steering dial (Windsteer, Racesteer, Autopilot), what is stale is not drawn, or shows `--`: an old marker among live ones gives a wrong direction to steer by. `liveValue(reading())` gives null then. The HTML readouts around the dial keep their last value, under the mask. Not a rule for other gauges.
  - A widget the user acts through (buttons, switches) says `hasControls: true` in its definition, so its card's mask leaves them readable. A group that shows an active alarm sets `[kipStaleGroupLive]`: an alarm is never masked.
  - A value worked out from others (a total, a volume from a level) is as stale as its sources: `combine()` does it.
  - Return `false` from an `observe()` callback for a path the widget does not use (a device it does not show) or a value that never changes (a name, a rating), so its staleness does not count. For a reading that an option shows or hides, the second argument says when it counts: `reading('depthPath', () => this.cfg().depthEnable)`.
  - The mask does the whole look: no stale colour, marker or room for one in the widget.
  - A lost connection is shown once, on the dashboard.
- No REST call in a widget: use a `core/` API client (e.g. `AutopilotApiClientService`).
- One source per path, from the config (`default` or a specific source); an update carries no source and a widget never arbitrates between sources. Why: `docs/architecture.md`, Widgets, Sources.
- A complete `DEFAULT_CONFIG`, in the widget's `.config.ts`, declares every config key the widget uses, and gives the config its type (`ConfigOf`): no interface to write. A value that can be empty or that is one of a few words says so there (`null as number | null`). Of a path, `DEFAULT_CONFIG` holds only what the user sets (`path`, `source`, `sampleTime`, unit); `PATHS`, beside it, says what the path is (title, type, filters) and holds the paths and units the code sets (`WidgetPaths`, `core/widget/widget-paths.ts`). `OPTIONS` lists what the user can set.
- `WidgetConfig` (`core/widget/widget-config.ts`) holds only the keys that code outside the widgets reads. Never add a key of one widget to it.

## Behaviour

- Explicit paths by default. A wildcard only discovers paths that are not known ahead; turn what it finds into a stable state of the widget (same devices, same order).
- Observe streams from effects that react to config, inside `untracked()`, never from lifecycle hooks. Keep the wiring in one place in the component.
- Transient UI state in signals; never mutate the merged config object.
- Edit mode belongs to the host: `WidgetHost2Component` makes the widget `inert`, so no touch, click or key reaches it. Do not add overlays or edit mode checks to a widget. Read `DashboardService.isEditMode` only to show other content in edit mode.
- A gauge stops its needle or bar at the ends of its scale. When the scale is set in Signal K or in the options, the number stops too (the gauges of the kit do it; `valueOnScale()` elsewhere); when it is KIP's own, the number stays the true one. A bar against a rating (a current limit, a rated power) is not a scale: its number always stays the true one, to show an overload.
- Convert units with `UnitsService.convertToUnit()`, never with a factor in the widget (`/ 1852`, `* 60`). A unit it lacks is added there. An exception needs a good reason and the user's approval. Format numbers with the existing format helpers.
- A widget that keeps chart or trend datasets declares them in `datasetsForWidget()` (`WidgetDatasetOrchestratorService`) and only reads them: they follow its config. The widget UUID owns its datasets and must stay stable.

## Rendering

- Read `docs/widget-styling.md` before you create a widget or change how one looks: it lists the shared components, SCSS partials, helpers and tokens by need, and a widget to take as a model for each kind. Reuse them before writing widget-local equivalents.
- HTML for readings, rows, bars and controls; SVG for dials and anything that turns; canvas for charts only.
- SVG is drawn in the template. D3 is for geometry and animation, through `widget-kit/gauges/dial-geometry.ts` and `tween.util.ts`: no hand-written arcs, animation loops or D3-built gauges.
- A widget fills the box the host gives it and never sizes itself from its content: `widget-host2` is its layout boundary (`contain: size layout`), so an update lays out that widget only.
- On an update, write to the DOM only what changed, D3 joins included: never set unchanged text, attributes or styles again. Each write makes the browser restyle or lay out again.
- Measure text with the `text.util.ts` helpers, not by reading layout from the DOM (`getBoundingClientRect`, `offsetWidth`, `getComputedTextLength`) on each update.
- Nothing runs per frame when nothing changes: render on data changes, animate only through `tween.util.ts` (the fill of a small bar or arc: a CSS transition), and bound any list that grows with incoming data (targets, tracks, samples).
- Colours come from theme roles through the shared colour helpers (base, dim and zone-aware variants); no hex values. Zone colours map to alarm/warn/normal roles and respect `ignoreZones` when the widget supports it.
- The unit after a main reading takes the shared style, `.kip-unit` or `.kip-degree`, never a size or colour of the widget's own. How: `docs/widget-styling.md`, Units.

## Registration and tests

- The widget's `.definition.ts` describes it (name, description, icon, category, the sizes that differ from `WIDGET_SIZE`, plugins, its `.config.ts` as `config`, `automaticHistory: false` when the KIP plugin must not record its paths, `hasControls: true` when the user acts through it, loader). Adding a widget changes nothing else but `widgets/widget-registry.ts`: its import and its entry.
- Its icon is `widget-<name>.icon.svg`, in its folder, in the two tones of `docs/widget-styling.md`, Icon. `src/assets/svg/icons.svg` is for KIP's own screens and the dashboards.
- `.definition.ts` and `.config.ts` are loaded at startup: they never import the component, nor a heavy library.
- A selector never changes: saved dashboards hold it.
- `widget-registry.spec.ts` checks that every widget is registered, and for each one: its selector, its options, its paths and that it shows with its default config. `widget-icons.spec.ts` checks every icon. A new widget has nothing to add there.
- Tests go past "it creates": cover path/config handling and at least one domain behaviour.
