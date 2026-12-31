# KIP

KIP is a marine instrument panel (MFD) for Signal K: an Angular 22 web app plus a Signal K server plugin. Widgets show Signal K paths on user dashboards.

- App: `src/app/`: `core/` (one folder per subject, contracts, utilities), `widget-kit/` (reusable pieces to build widgets), `widgets/` (one folder per widget), `kip-ui/` (KIP's own interface: dashboard, menus, pages, dialogs). A widget imports only from `core/` and `widget-kit/`. Where a file goes: `docs/architecture.md`, "Folders".
- Plugin: `kip-plugin/src/` (TypeScript, built to the generated `plugin/` folder). Under `/plugins/kip/` it serves display remote control and history series; it answers history reads as the Signal K History API provider `kip`, and it also publishes AIS target status.
- Stack: Angular 22 (standalone, signals, zoneless change detection), Angular Material, gridstack, Chart.js, d3, Vitest.
- Base path is `/@mxtommy/kip/` in dev and build output. Keep it working.

## Commands

- `npm run dev`: dev server at `/@mxtommy/kip/`; asks which Signal K server to proxy to (`npm run dev -- <name or URL>` skips the question). How it works: `README.md`, "Choosing the Signal K server".
- `npm test`: app unit tests (Vitest through `ng test`). `npm run test:plugin`: builds and tests the plugin.
- `npm run test:e2e`: end-to-end tests (`e2e/`) against real Signal K servers in Docker, which it starts and removes itself. Run by hand, not in CI. Before you run or write one, read `.claude/rules/e2e-tests.md`.
- `npm run lint`: ESLint (`no-explicit-any` is an error), then Stylelint on the styles of KIP's interface (`docs/app-styling.md`, What the lint checks). `npm run test:lint-rules`: the tests of KIP's own lint rules (`tools/eslint/`, `tools/stylelint/`).
- `npm run build:dev`: quick app build check after a change (use it where a guide says `ng build`; `angular.json` has no default configuration).
- `npm run build:all`: plugin + production app.
- `npm run generate:widget`: Host2 widget schematic (see `docs/widget-schematic.md`). `npm run test:schematics`: its tests.

CI runs lint, lint rule tests, app tests, schematic tests, plugin tests and the production build. Run the ones that match your change before calling it done.

## Architecture anchors

- Live data: `SignalKConnectionService` → `SignalKDeltaService` → `DataService` → widgets. `DataService` hands out RxJS Observables: bridge them with `toSignal()`, or subscribe with `takeUntilDestroyed()`. No hand-written unsubscribe bookkeeping.
- Target Signal K server 2.38 or later. No code, fallback or test for older servers.
- Configuration: `ConfigService` (SignalStore, `core/config/`) holds the active configuration, settings and dashboards. Read its signals; change it only through its methods, which save it.
- No new `reloadApp()` or `location.reload()`. A change of configuration, session or connection reaches the app through its services and their signals, and the app follows without restarting. The one that remains (`AppLifecycleService.reloadApp()`) is the last resort of `SessionScopeService`, when a change of identity fails.
- Signal K v2 REST: call through `SignalKV2ApiService` and the API's client (`HistoryApiClientService`, `AutopilotApiClientService`, `NotificationsApiClientService`). No hardcoded `/signalk/v2/api` URL. No `HttpClient` in widgets or KIP UI.
- Signal K types: `import type` from `@signalk/server-api` (`PathValue`, `AlarmStatus`, `AutopilotInfo`, `DiscoveryData`…); never import its values (CommonJS). Keep KIP's `ISkMetadata`, `States`, `Methods` and zone types. Do not write an interface that server-api already has.
- The mechanisms above, and the browser's storage, each have their owners: the only files that use them directly, listed in `tools/eslint/architecture-owners.cjs`. When `kip/architecture` refuses your code, go through the service its message names. Do not add an owner, change the rule or turn it off, by a comment or another way in: stop and ask the maintainer.
- Keep Signal K and plugin API contracts stable unless the change is deliberate and coordinated on both sides.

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
- New singleton services: `@Service()`; existing `@Injectable({ providedIn: 'root' })` is fine. A service that holds something of the signed-in user or device (configuration, live data, dashboards) belongs to the session: `@Service({ autoProvided: false })`, listed in `SESSION_SERVICES` (`core/session/session-providers.ts`).
- Forms: most are Reactive, some are template-driven (`ngModel`). Keep a form's existing style; a new form is Reactive or Signal Forms.
- Lazy-load routed pages with `loadComponent`.
- Components use external template and style files (`templateUrl`, `styleUrl`).

Some older files still break these rules (`standalone: true`, `@Input`, `ngClass`, `CommonModule`, `any`). Do not copy them; fix them only when the task covers that file.

For an Angular API question not answered here, use the `angular-cli` MCP server (`search_documentation`, `get_best_practices`) or the `angular-developer` skill. The rules above win where they differ from the generic guide.

Colours: use KIP theme roles and CSS variables; no hex values in TS or SCSS. Zone/state colours map to the theme's alarm/warn/normal roles.

Messages: short messages to the user go through `ToastService`: its documentation says which method to call and how to write the text.

Accessibility: WCAG AA (keyboard access, visible focus, labels, contrast). The template lint includes the accessibility rules.

Tests: add or update tests when behaviour changes; test behaviour, not internals; no timing-dependent tests.

Docs: JSDoc (purpose, params, return, example) on non-trivial public APIs. Lifecycle hooks and standard Host2 widget boilerplate are exempt.

Changes: keep the diff to the task, keep backward compatibility (saved user configs too), and say so clearly when a change is breaking.

## Documentation

The repo holds only documentation that is true now and in use. Decision history lives on GitHub.

- Docs describe the current state: how the code works, how to use it, and the reasons a rule still holds. No "before / after", "we used to", dated notes, migration diaries or plans.
- Change the docs in the same change as the code they describe. When a feature goes, its docs go too; when a plan is done, delete it.
- Decisions, alternatives, plans and their history go in GitHub issues, pull request descriptions and commit messages. Link to them if a doc needs the background.
- `CHANGELOG.md` is the exception: it is the release history for users, updated with each release.
- One topic, one place. Link to the owning doc instead of copying it. Where docs live:
  - `README.md`: what KIP is, install, contributor setup.
  - `src/assets/help-docs/`: in-app user help (listed in `menu.json`).
  - `docs/`: contributor and architecture docs.
  - `kip-plugin/README.md`: the plugin.
  - `CLAUDE.md`: only what holds for every task.
  - `.claude/rules/`: the constraints of one subject. Each loads with the files in its `paths`, and names the skill to use.
  - `.claude/skills/`: how to do one kind of task. Its description says when to use it. A skill does not point back to the rules.
- In these three, link to a section of a doc, and only where the task needs it; never to a whole doc "for reference".
