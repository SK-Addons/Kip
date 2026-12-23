---
paths:
  - "src/app/core/config/**"
  - "src/app/core/config-upgrade/**"
  - "src/app/core/services/dashboard.service*.ts"
  - "src/app/core/services/storage.service*.ts"
  - "src/app/kip-ui/pages/options/**"
  - "src/test-helpers/config.test-helper.ts"
---

# Configuration engine rules

## Parts (`src/app/core/config/`)

- `ConfigService`, a SignalStore, holds the active configuration: `settings.<key>()`, `dashboards()`, `access()`, `status()`, `currentDocument()`. Its methods are the only way to change it. Each applies the change at once, then hands it to the writer.
- `config-settings.ts`: the settings (`IKipSettings`), their defaults (`DEFAULT_SETTINGS`), their checks (`RULES`) and where each is saved (`settingPath()`).
- `config-dashboards.ts`: pure functions that turn a dashboard change into the new list and its JSON Patch.
- `ConfigWriterService` and `config-targets.ts`: save where `access()` says (the server's `applicationData`, this browser, or memory only), one request at a time, with retries and conflict handling.
- `config-loader.ts`: reads the configuration for the session; `startingConfig()` and `blankConfig()` give a new one.
- `LocalConfigService`: this display's own settings (`kipUUID`, the sign-in choice, remote sources), kept in its browser, outside the engine.

## Working with it

- Read settings and dashboards from `ConfigService`'s signals. Change them only through its methods: `setSettings()`; `addDashboard()`, `updateDashboard()`, `removeDashboard()`, `moveDashboard()`, `saveLayout()`; `replaceDocument()`, `resetConfiguration()`, `loadDemo()`. Nothing else writes the active configuration: no direct `ApplicationDataApiClientService` or `localStorage` write for it.
- KIP UI reaches dashboards through `DashboardService`, which keeps the UI state (active dashboard, edit mode, edit draft) and calls the store.
- A new setting: its field in `IAppConfig`, then `IKipSettings`, `DEFAULT_SETTINGS`, its rule in `RULES`, and `settingPath()` if it is not saved under `/app`. A saved configuration without it gets the default; nothing is written at load.
- A dashboard is addressed by its id, never by an index kept from earlier. One call is one request, which first tests the id at its position: a file changed elsewhere fails the test instead of being overwritten.
- State is replaced, never changed in place: new arrays and objects. Consumers compare references.
- An edit stays in the grid until Save, which is one `saveLayout()`. Cancel reloads the dashboard from the store.
- Replacing the whole configuration goes through `replaceDocument()`: access check, document check (a configuration KIP cannot use is refused, `whyUnusable()`), save, load, then the app opens the first dashboard. A configuration change never reloads KIP.
- A conflict drops what waits to be saved. `ConfigService` reads the configuration again and tells the user; nothing is replayed.
- Toasts: a change refused or lost is a `problem`; a change KIP still keeps or retries is an `issue`; a user action that is done gets a `confirmation`, from the UI that started it.
- Datasets are not in the configuration: they are derived from the widgets, never saved.
- `StorageService` handles only the other named configurations (Configuration page, upgrade), never the active one.
- Tests: pure functions in `config-*.spec.ts`; consumers use `fakeConfigService()` and `loadDashboards()` from `src/test-helpers/config.test-helper.ts`.
