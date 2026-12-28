---
paths:
  - "src/app/core/config/**"
  - "src/app/core/dashboard/dashboard.service*.ts"
  - "src/app/kip-ui/pages/options/**"
  - "src/test-helpers/config.test-helper.ts"
---

# Configuration engine rules

## Parts (`src/app/core/config/`)

- `ConfigService`, a SignalStore, holds the open profile: `settings.<key>()`, `dashboards()`, `profile()`, `access()`, `status()`, `currentDocument()`; and the lists, `profiles()`, `templates()`, `defaultTemplate()`. Its methods are the only way to change them. Its features (`config-profiles.feature.ts`, `config-templates.feature.ts`, `config-upgrade.feature.ts`, with `config-collection.ts`) give the operations on the profiles, the templates and the upgrade, each ending with a `TConfigOutcome`.
- `config-rules.ts`: the rules, pure functions (the starting configuration, copies with new ids, Start fresh, names, uploads, what the upgrade makes). `ConfigService` applies them; the storage knows none.
- `config-entries.ts`: how the configurations are kept (profiles and templates by id, the default template), and where an entry is.
- `config-settings.ts`: the settings (`IKipSettings`), their defaults (`DEFAULT_SETTINGS`), their checks (`RULES`) and where each is saved (`settingPath()`).
- `ConfigWriterService` and `config-targets.ts`: the only door to the storage. Each storage says how a save ended (`TWriteResult`); the writer knows no protocol. The applicationData client, and this browser's storage, refuse everything once the session is over. Profiles where `access()` says (the server's `applicationData`, this browser, or memory only), templates in Global; changes one request at a time, with retries and conflict handling. `config-loader.ts` only reads, through the writer's readers, and writes nothing at load.
- `LocalConfigService`: this device's own settings (`kipUUID`, its name, Remote Control, the sign-in choice, remote sources), kept in its browser, outside the engine.

## Working with it

- Profiles, templates and the Configurations tab follow `src/app/core/config/profiles-scenarios.md`. Read it before changing them; when a change would contradict it, stop and ask whether the scenario or the code changes. A case and its test change together, and the test names the case's id (`CF-B5`).
- Read settings and dashboards from `ConfigService`'s signals. Change them only through its methods: `setSettings()`; `addDashboard()`, `updateDashboard()`, `removeDashboard()`, `moveDashboard()`, `saveLayout()`; `replaceDocument()`, `resetConfiguration()`, `loadDemo()`; the profiles' and templates' operations. Nothing else reads or writes the configurations: no direct use of the writer, the storage, `ApplicationDataApiClientService` or `localStorage` for them. ESLint refuses it (`kip/architecture`).
- A page without a Save button binds its controls with `settingsForm()` (or `liveForm()` for other values, such as `LocalConfigService`'s), in `live-form.ts`: a signal form whose every valid change is saved at once.
- KIP UI reaches dashboards through `DashboardService`, which keeps the UI state (active dashboard, edit mode, edit draft) and calls the store.
- A new setting: its field in `IAppConfig`, then `IKipSettings`, `DEFAULT_SETTINGS`, its rule in `RULES`, and `settingPath()` if it is not saved under `/app`. A saved configuration without it gets the default; nothing is written at load. Raise the configuration version only when saved data must be converted (`upgrade/`).
- A dashboard is addressed by its id, never by an index kept from earlier. One call is one request, which first tests the id at its position: a file changed elsewhere fails the test instead of being overwritten.
- State is replaced, never changed in place: new arrays and objects. Consumers compare references.
- An edit stays in the grid until Save, which is one `saveLayout()`. Cancel reloads the dashboard from the store.
- A whole profile replaced, opened or made goes through `ConfigService` (`replaceDocument()`, Start fresh, the profiles' operations, the upgrade): access check, document check (a configuration KIP cannot use is refused, `whyUnusable()`), save, load, then the app opens the first dashboard. A configuration change never reloads KIP.
- A conflict drops what waits to be saved for the profiles or templates of the refused request (`conflictedEntries()`); the others' changes go on. When the open profile is one of them, `ConfigService` reads it again and tells the user; nothing is replayed.
- `StorageService` serves only the older Configuration page's named configurations; it refuses the engine's members (`ENGINE_MEMBERS`).
- Tests: pure functions in `config-*.spec.ts`; consumers use `fakeConfigService()` and `loadDashboards()` from `src/test-helpers/config.test-helper.ts`.
