# KIP

KIP is a marine instrument panel (MFD) for Signal K: an Angular 22 web app plus a Signal K server plugin. Widgets show Signal K paths on user dashboards.

- App: `src/app/` (core services, components, directives in `core/`; widgets in `widgets/`; widget setup UIs in `widget-config/`).
- Plugin: `kip-plugin/src/` (TypeScript, built to `plugin/`), serves the history series API under `/plugins/kip/`.
- Stack: Angular 22 (standalone, signals, zoneless change detection), Angular Material, gridstack, Chart.js, d3, Vitest.
- Base path is `/@mxtommy/kip/` in dev and build output. Keep it working.

## Commands

- `npm run dev`: dev server at `/@mxtommy/kip/`.
- `npm test`: app unit tests (Vitest through `ng test`). `npm run test:plugin`: builds and tests the plugin.
- `npm run lint`: ESLint (`no-explicit-any` is an error).
- `npm run build:dev`: quick app build check after a change (use it where a guide says `ng build`; `angular.json` has no default configuration).
- `npm run build:all`: plugin + production app.
- `npm run generate:widget`: Host2 widget schematic (see `docs/widget-schematic.md`).

CI runs lint, app tests, plugin tests and the production build. Run the ones that match your change before calling it done.

## Architecture anchors

- Live data: `SignalKConnectionService` → `SignalKDeltaService` → `DataService` → widgets.
- History series: `DashboardService` → `DashboardHistorySeriesSyncService` → `KipSeriesApiClientService` → plugin `/plugins/kip/series/reconcile`.
- Datasets: `WidgetDatasetOrchestratorService` is the only write-owner (create/edit/remove). Cleanup is by owner widget UUID (`uuid` and `uuid-*`), never by selector.
- History values → chart datapoints: only in `HistoryToChartMapperService` (`DatasetStreamService` delegates to it).
- Widgets use the Host2 contract (`WidgetHost2Component`, `WidgetRuntimeDirective`, `WidgetStreamsDirective`). `WidgetHost2Component` and `GroupWidgetComponent` extend gridstack's `BaseWidget`; that is expected. Do not bring back the old KIP base-widget inheritance in widgets.
- Plugin config goes through `PluginConfigClientService`. Do not add plugin install/uninstall behaviour unless asked.
- Keep Signal K and plugin API contracts stable unless the change is deliberate and coordinated on both sides.

Background and rationale: `docs/architecture.md`.

## Types: `interfaces/` vs `contracts/`

Both folders stay; do not merge them.
- `src/app/core/interfaces/`: app and widget typing. Widget config shapes live in `widgets-interface.ts`.
- `src/app/core/contracts/`: stable cross-boundary contracts. `kip-series-contract.ts` is shared with the plugin.

## Code rules

TypeScript
- Strict types. No `any` (use `unknown`); do not loosen the TS or lint config to get past an error.
- Small, single-purpose functions and classes; descriptive names; immutable updates for shared data.
- Comments only where intent is not obvious.

Angular (v22)
- Standalone components; do not write `standalone: true` or `changeDetection: OnPush` (both are defaults).
- `input()` / `output()`, not `@Input` / `@Output`; `model()` for two-way binding. `inject()`, not constructor injection.
- Host bindings in the `host` object, not `@HostBinding` / `@HostListener`.
- Signals for state, `computed()` for derived state, `linkedSignal()` for state that derives from a source but can also be set locally; `set`/`update` (never `mutate`).
- Native control flow (`@if`, `@for`, `@switch`); `[class.x]` / `[style.x]` bindings, not `ngClass` / `ngStyle`.
- Import only the directives and pipes a component uses, not `CommonModule`.
- New singleton services: `@Service()`; existing `@Injectable({ providedIn: 'root' })` is fine.
- Forms: existing forms are Reactive; Signal Forms are allowed for a new form.
- Lazy-load routed pages with `loadComponent`.

Some older files still break these rules (`standalone: true`, `@Input`, `ngClass`, `CommonModule`, `any`). Do not copy them; fix them only when the task covers that file.

For an Angular API question not answered here, use the `angular-cli` MCP server (`search_documentation`, `get_best_practices`) or the `angular-developer` skill. The rules above win where they differ from the generic guide.

Colours: use KIP theme roles and CSS variables; no hex values in widget TS or SCSS. Zone/state colours map to the theme's alarm/warn/normal roles.

Accessibility: WCAG AA (keyboard access, visible focus, labels, contrast). The template lint includes the accessibility rules.

Tests: add or update tests when behaviour changes; test behaviour, not internals; no timing-dependent tests.

Docs: JSDoc (purpose, params, return, example) on non-trivial public APIs. Lifecycle hooks and standard Host2 widget boilerplate are exempt.

Changes: keep the diff to the task, keep backward compatibility (saved user configs too), and say so clearly when a change is breaking.

## Area rules and skills

Path-scoped rules in `.claude/rules/` load with the files they cover (widgets, widget config, electrical widgets, history and datasets, plugin and contracts).

Skills in `.claude/skills/`:
- `kip-host2-widget`: change a widget's runtime or stream wiring.
- `kip-widget-creation`: create a new widget.
- `kip-dataset-orchestration`: dataset lifecycle and ownership cleanup.
- `kip-history-series-reconcile`: series reconciliation, history mapping, history dialog.
- `angular-developer`: Angular API reference (signals, DI, forms, routing, testing).
