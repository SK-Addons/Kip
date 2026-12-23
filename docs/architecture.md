# KIP architecture

How KIP's main parts fit together and why the rules in `CLAUDE.md` and `.claude/rules/` hold. This file describes the current state; update it with the code it describes.

## Folders

`src/app/` has five folders. Each one answers "who is this for?":

| Folder | Holds | May import |
| --- | --- | --- |
| `core/` | The foundation: services (one folder per subject), contracts, interfaces, directives, utilities | `core/` |
| `widget-kit/` | The pieces a widget is built from: components, SCSS partials and helpers | `core/`, `widget-kit/` |
| `widgets/` | One folder per widget | `core/`, `widget-kit/` |
| `widget-config/` | The controls of the widget options dialog | all but `kip-ui/` |
| `kip-ui/` | KIP's own interface: dashboard, widget host, menus, pages, dialogs | everything |

A widget author works in `widgets/` and takes from `widget-kit/` and `core/`. A widget never imports another widget, so one can be added, changed or removed without touching the rest.

Where a new component goes:

1. KIP uses it around the widgets or in its own screens: `kip-ui/`.
2. A widget puts it in its template, and others could too: `widget-kit/`, in the folder of its subject (`layout`, `gauges`, `charts`, `controls`, `devices`, `racing`, `embedded-page`).
3. It only makes sense in one widget: a subfolder of that widget, such as `widgets/windsteer/svg-windsteer/`.

A piece of the kit is easiest to reuse when it takes its values and colours as inputs and knows neither Signal K paths nor the widget's config. `bar-gauge` is the model.

The services of `core/` are in one folder per subject, with their helpers and tests:

| Folder | Subject |
| --- | --- |
| `display/` | The device that shows KIP: page visibility, screen, sounds, first touch, theme and night mode |
| `signalk/` | The link to the server: connection, WebSocket stream, subscription, PUT requests, base of the REST calls, autopilot client |
| `session/` | Startup, sign-in, SSO and device access |
| `config/` | KIP's configuration and its files on the server. `upgrade/` converts the configurations saved by earlier versions |
| `data/` | The values received: paths, units, AIS targets; and the timers |
| `dashboard/` | Dashboards, the registry of the widgets, widget editing, remote control of dashboards |
| `history/` | History API, series reconciliation, datasets |
| `notifications/` | Signal K notifications and the alarm badge |
| `plugin/` | Configuration of the server's plugins |
| `ui/` | What opens or drives KIP's interface: dialogs, toasts, side bars, shortcuts |

A new service goes in the folder of its subject, and so does the client of an API that serves one subject. The folder says nothing of a service's lifetime: `SESSION_SERVICES` lists those that belong to the session.

Helpers go with their subject, the same way: a function that only serves stale data display goes in `widget-kit/stale/`, one about devices in `widget-kit/devices/`, so whoever works on a subject finds all of it in one folder. `core/utils/` keeps what has no subject of its own (text measuring, number formatting, geometry). A function is not made a service to be easier to find: a service is for shared state or dependencies.

A subject of KIP's own gets a folder of its own, so its rules apply to the whole folder: `core/session/` holds sign-in, SSO and device access (services, helpers, their tests and `session-scenarios.md`), and `kip-ui/session/` its dialogs and `SessionShellComponent`, which `AppComponent` shows: the user's session (side bars, pages, upgrade, first start, alarm badge). `AppComponent` keeps only what lasts as long as the app. Generic dialogs stay in `kip-ui/shared/`. `core/config/` holds KIP's configuration: `ConfigService`, a SignalStore, holds the settings and the dashboards as signals and applies their changes; `ConfigWriterService` saves them where the session's access says (`config-access.ts`); `local-config.service.ts` keeps this display's own settings (its id, the sign-in choice, the remote sources choice) in its browser, never on the server.

A widget's folder is its name without `widget-` (`widgets/numeric/`). Its files, class and selector keep the prefix (`widget-numeric.component.ts`). Saved dashboards hold the selector: it never changes.

ESLint checks the imports (`eslint.config.js`). Widget and kit code may not import `DataService`: a widget reads its paths, exact or wildcard, through `WidgetDataDirective`, and each update carries the value, zone state, staleness and metadata. Two kinds of links go from `core/` to the folders above it:
- `WidgetService` is the registry of the widgets and loads each one on first use.
- `DialogService`, `ToastService`, `NotificationOverlayService` and `WidgetEditService` open a part of the interface.

## One server: the one that serves KIP

KIP is always loaded from the Signal K server it talks to, and `SignalKConnectionService.serverUrl` is the page origin. Discovery (`GET /signalk`) gives the HTTP and WebSocket paths; KIP puts them on the page origin and ignores the host the server announces. Behind a reverse proxy or a tunnel (the Victron VRM portal), the server announces its internal address, which the browser cannot reach and which would not get the session cookie. In development, the dev server proxies the Signal K paths to a server of the developer's choice (`README.md`, "Choosing the Signal K server").

What KIP receives has one owner, `SignalKSubscriptionService`: this vessel only, or every context, from the display's remote-sources choice. `SignalKDeltaService` asks it for its `?subscribe=` at each opening of the WebSocket, which keeps one listener per display on the server (a `subscribe` message on `*` would add one per path). A change opens the WebSocket again, which is not a lost connection, and `DataService` drops what KIP no longer receives. When `DataService` drops data (that, or an AIS target it evicts), widgets reading it show no value and `pathsRemoved$` tells the services that keep a copy: AIS targets, path discovery.

## Session and access

The supported scenarios (who connects, server modes, where configurations are stored, and what KIP does for each combination) are in [`src/app/core/session/session-scenarios.md`](../src/app/core/session/session-scenarios.md).

- **The server's session cookie.** KIP signs a user in with `POST /signalk/v1/auth/login` (`rememberMe`); the server sets its httpOnly cookie, shared with the Admin UI and the other web apps of this browser, and renews it itself. KIP stores no password and no user token. Signal K recommends this for web apps: one session per browser, so devices never sign each other out.
- **One source of truth.** `AuthenticationService.session` comes from `GET /skServer/loginStatus`: who is signed in (`user`, `device`, `anonymous`, `signed-out`, or `open` when the server's security is off), the access level (`isAdmin`, `canWrite`) and the SSO settings. It is checked at startup, after sign-in and sign-out, when the WebSocket opens or drops, and when KIP comes back to the screen. A check that gets no answer keeps the last session; only the latest of overlapping checks applies.
- **KIP follows a change of identity without reloading.** When another user or device takes over, or nobody is signed in any more (`identityChanged$`), `SessionScopeService` replaces the session: it closes the session's dialogs, takes what it shows away, destroys its injector (live data, configuration, datasets, writes still waiting), then starts another. Nothing of a user is left to be saved under the next. `StartupScreenComponent` shows meanwhile. Where the sign-in shows and where KIP then opens: `session-scenarios.md`, §6. A change of identity while a session starts is followed once it has started. If the replacement fails, KIP reloads the page, its only reload.
- **The startup and a change of session run the same steps**, in `SessionScopeService`, with the steps of `AppNetworkInitService`: the sign-in when it is needed (`signIn()`), then the session's part (`SessionStartService.start()`, through `startSession()`), which loads the configuration, runs the first start of a user or device that has none yet, loads the datasets, then opens the live data stream. So the configuration and the datasets are there before any page, guard or widget. At startup, `initNetworkServices()` first connects and checks the session, all in the app initializer in `main.ts`, under the startup spinner of `index.html`. A step the server or the connection makes fail is tried until it succeeds (`StartupRetryService`; R1 to R4 in `session-scenarios.md`): KIP never shows a session without its configuration. Before a user takes the place of another in KIP, `SignInCheckService` looks at the new user's configuration with requests of its own, which leave the session cookie alone: a configuration KIP cannot use is asked about while Cancel still changes nothing.
- **The session has its own injector.** `SessionScopeService` creates it under the app's, with the session's services (`SESSION_SERVICES` in `session-providers.ts`): what they hold was read, received or chosen for one user or device. `AppComponent` creates `SessionShellComponent` from it, so pages, widgets and dialogs inject them as any other service. The services that outlive the session (connection, authentication, sounds, screen, this display's settings) stay in the app's injector.
  - The dependency goes one way: a session service may inject an app service, never the reverse. The session hands plain values to the app's services (`SettingsSyncService`). A session service is not provided anywhere else, so an app service that asks for one fails with `NG0201`.
  - Route guards run in the app's injector: they reach the session through `SessionScopeService.injector()`.
  - Material's dialogs and bottom sheets are provided again in the session, so what the session opens injects from it.
- **Leaving for SSO holds the app.** A sign-in with the SSO provider leaves the page, which comes back signed in. `signIn()` returns `'leaving'` and nothing more starts, so nothing reads or writes a configuration on a page that is going away.
- **A page change closes the open dialogs** (`RouterOverlayNavigationService`), a step back in the browser included. Not without a session: the dialogs are then the startup's, and KIP waits for their answer.
- **One configuration store.** `ConfigService` holds the active configuration, settings and dashboards, and is the only code that changes it: the app reads its signals and calls its methods, which apply a change at once and hand it to `ConfigWriterService` to save. This display's own settings stay in `LocalConfigService`, in its browser; datasets are not saved, they follow the widgets; `StorageService` handles only the other named configurations (Configuration page, upgrade).
- **The configuration engine saves operations.** A setting is one JSON Patch `add`; a dashboard change (`config-dashboards.ts`) is one patch that first tests the dashboard's id at its position, so a file changed on another device fails the test (409, or 500 on a 2.38 server) instead of being overwritten, and KIP reads the configuration again. One call is one request, all or nothing. An edit is saved in one request at Save; until then the grid is the draft. Replacing the whole configuration (Reset, Demo, Restore, Upload, first start, upgrade) goes through `ConfigService.replaceDocument()`: saved, then shown through its signals, without reloading KIP. Nothing is written at load: a file without dashboards shows a blank one until the first change.
- **Configuration location follows the session.** `configAccessFor(session)` (`ConfigService.access()`) decides: signed in (user or device) with Read/Write or Admin, the configuration is read and saved on the server, in the principal's `applicationData`; read-only, it is read from the server (else the admin's default configuration template, else KIP's blank configuration) and changes stay in memory; otherwise it stays in the browser. When the server refuses a save of the active configuration (Signal K answers 401), KIP checks the session: signed out or another identity replaces the session; rights lowered to read-only switch it to memory-only saving. The connection settings in the browser (`connectionConfig`) keep only the display's `kipUUID`, the remote-sources choice and `signInExpected`: whether this device signs in, so KIP asks to sign in, in a dialog over the startup spinner, when there is no session.
- **SSO.** When `loginStatus` reports SSO (`oidcEnabled`), the sign-in dialog offers "Sign in with <provider>". `SsoSignInService` sends the page to the server's `oidcLoginUrl` with the current page as `redirect` (a path on the same origin only, `sso-sign-in.util.ts`); the server signs the user in with the provider, sets its usual cookie and sends the page back, where the startup finds the session as after the form. With `oidcAutoLogin`, the startup goes to the provider without the dialog, for a display where `signInExpected` is set (not after a Sign out), never in an iframe, and at most 3 times per tab (`sessionStorage`), so a sign-in that never sticks cannot loop. Sign out stays the Signal K sign-out; the provider session stays open. To try it in development, point the server's SSO `redirectUri` at the dev server (`http://localhost:4200/signalk/v1/auth/oidc/callback`): the proxy carries the whole exchange.
- **Calls follow the rights.** What KIP does on its own checks `canWrite` (remote control paths, history series reconcile) or `isAdmin` (enabling or configuring a plugin) before calling, so a read-only or anonymous session sends nothing the server would refuse. Both are true when the server's security is off.
- **Device access token.** A display without a user may hold one (requested through Signal K's REST access request with no permission, so the admin chooses it when approving in the Admin UI; KIP keeps the request's address, so a lost connection or a reload waits on the same request). It is sent in the `Authorization` header to the server and in the WebSocket and Freeboard-SK URLs. The server reads the cookie first on REST but the token first on the WebSocket, so requests with the token leave the cookie out (`credentials: 'omit'`, which needs HttpClient's fetch backend): a display with a token stays the device even when a user signs in to the Admin UI in the same browser. A token the server no longer accepts (revoked or expired) is deleted at once and the user is told.

## Signal K v2 REST calls

- **One base.** Calls to `/signalk/v2/api/...` go through `SignalKV2ApiService`, never through hardcoded paths. Signal K server discovery (`GET /signalk`) lists only v1 endpoints, so the base URL is the v1 URL from discovery with `/v1/api/` turned into `/v2/api/`. Not connected means `no-endpoint`, and no request is sent.
- **One result shape.** `skHttpRequest` (`signalk-http-request.util.ts`) sends the request, never throws and returns the data or a normalized error (`ISkHttpResult`): 400 `invalid`, 401 `unauthorized`, 403 `forbidden`, 404 `not-found`, 501/503 `unavailable`, 0 `network`. The message is the server's own (`message`, or `error` for History). It is not tied to v2, so other Signal K REST clients can use it.
- **API present ≠ provider active.** `hasApi()` reads `GET /signalk/v2/features` once per server discovery and says whether the server has an API. Whether that API can serve depends on the API, because the server reports it differently: History answers 501 without a provider, Notifications 501 when the core manager is disabled, Autopilot an empty `{}` list. So each client (History, Autopilot, Notifications) owns that rule, its parameters and its response parsing.
- **Autopilot.** `AutopilotApiClientService` is the widget's and the options' only way to the Autopilot API (the V1 plugin PUTs stay for `apiVersion: 'v1'`). Providers work in two ways: modes plus an engaged state (pypilot, Furuno, Garmin), or engaged states used as modes (`@signalk/signalk-autopilot`: Raymarine, B&G / Simrad / Navico). `selectMode()` sends what each expects and `steeringModes()` lists the choices; `mode` is optional, so the widget shows `state` when it is missing.
- **Notifications.** They arrive on the WebSocket; actions (silence, acknowledge, clear) go through `NotificationsApiClientService` by the notification's `value.id`, and `notificationActions()` reads which ones the server allows from `value.status`. No V1 PUT: on a current server the alarm's source overwrites it on its next update.
- **Types, not runtime code, from `@signalk/server-api`.** Import its types with `import type` only: the package is CommonJS and its entry loads server-side dependencies.

## History series and datasets

- **History series orchestration.** `DashboardService` → `DashboardHistorySeriesSyncService` → `KipSeriesApiClientService` → plugin `/plugins/kip/series/reconcile`. The dashboard knows which widgets exist, so it is the one place that can tell the plugin which series to keep. Widgets and dialogs never talk to the reconcile endpoint, which keeps the plugin's series list consistent with saved dashboards.
- **Datasets follow the widgets.** A dataset's whole configuration comes from its widget's options, so datasets are derived, not saved: `WidgetDatasetOrchestratorService.wanted` computes them from the widgets of all dashboards, and `DatasetStreamService` starts, stops or restarts them to match. The dashboard being edited counts with its draft (`DashboardService.draft`), so a chart added in an edit records at once and a cancelled edit leaves nothing. There is no cleanup to do and no orphan to prune.
- **Owner UUID.** A widget's datasets carry its UUID (`uuid`, or `uuid-*` for widgets with several datasets); history series use the same rule. Widget UUIDs must therefore stay stable.
- **History provider.** KIP follows the Signal K model: providers register, the server has one default, and a request may name its provider. Each display chooses where it reads (`IAppConfig.historyProvider`, Settings › Display): with "KIP", and the KIP plugin a registered provider, `HistoryApiClientService` reads with `provider=kip`; with "Server default" it leaves `provider` out and the server's default answers. The choice changes nothing on the server: the KIP plugin's own settings (recording series, being a provider) belong to the administrator in the Signal K Admin UI. KIP never sets the server default: the first provider to register becomes it unless the user picks one in the Signal K Admin UI.
- **Shared history mapping.** `HistoryToChartMapperService` turns history API values into chart datapoints. `DatasetStreamService` and the history dialog both use it, so charts and dialogs show the same data the same way.
- **Widgets read their datasets.** A chart or trend widget declares its datasets in `datasetsForWidget()` and reads them (`DatasetStreamService.datasets`, `observeDataset()`); it builds its chart when its dataset appears or starts again.

## Widgets

- Widgets are Host2 widgets: the host provides config (`WidgetRuntimeDirective`) and data streams (`WidgetDataDirective`); the widget renders.
- **Sources.** A widget reads each path, exact or wildcard, from one source: `default` or the one source set in the widget config. A path update carries no source. `default` is the value Signal K's source priority lets through; when several sources write one path without a priority, each delta overwrites the last and the value alternates. Picking among sources is the user's job, in Signal K (source priority) or in the widget config (a specific source): KIP never merges, compares or arbitrates sources, and a widget does not tell devices apart by source.
- The host owns edit mode. It puts the native `inert` attribute around the widget, so touches go to the host's card (move, widget menu, options) and the keyboard cannot reach a control. One rule covers every widget on the dashboard, the ones nested in another widget and iframes: none of their controls can operate a device while the dashboard is edited. The Chartplotter panel is next to the dashboard, without a host: it stays usable.
- `WidgetEditService` opens the widget menu and the options, for the host and for groups (`GroupWidgetComponent`). It is the one place that checks edit mode and keeps a second menu or dialog from opening. Groups are not hosted: they take the gestures on their title and empty areas themselves.
- Widgets render in HTML or SVG with shared KIP tokens, the KIP widget title and zone colours. Which one to use, and the shared building blocks: `docs/widget-styling.md`.
- Each `widget-host2` is a layout boundary: a widget's size comes from the grid only. A widget that sizes itself from its content, or draws outside its box, makes every update lay out the whole dashboard. Outside edit mode the grid does not animate: a window resize would otherwise resize and refit every widget frame by frame.
- New widgets start from the Host2 schematic (`npm run generate:widget`, see `docs/widget-schematic.md`). Manual creation is kept for widgets with non-standard runtime or stream wiring. The workflow is in the `kip-widget-creation` skill; Host2 runtime patterns are in the `kip-host2-widget` skill.
- Device widgets (electrical families, engines, tanks) share one framework: shared config contracts and family descriptors, a shared device setup UI, and shared helpers for formatting, Signal K metadata and colours. Each family keeps its own parsing and rendering, so a family can change its layout without touching the others, and a fix in the shared framework reaches every family.

## Stale data

KIP never times data out itself: Signal K server's Stale Data Detection does (server 2.31+, off by default), and KIP shows what it reports. One clock, on the server, for every display; the delay is set per path in Signal K (`meta.timeout`, `updateContract`).

- **Signal K → `DataService`.** A timed-out value arrives as `null` with `state.timedOut`. `SignalKDeltaService` reads it (a timed-out object times out its flattened leaves); `DataService` stores it per path and per source and exposes `IPathUpdate.staleness { stale, since, lastValue }` next to the value, so a widget tells a stale `null` from a `null` the sensor sent; `lastValue` is the last good value, in the path's display unit, for a widget that keeps showing it marked as stale. The next normal delta clears it. Fresh updates share one frozen object: nothing is allocated for them.
- **Connection loss.** `ConnectionStateMachine.dataStreamLost` is one signal, set when a live connection drops and cleared when the WebSocket is back; `DataService` passes it through. Nothing walks the paths. The dashboard shows it once: a pale grey veil over the whole dashboard (`DashboardComponent`), with the connection toast explaining; widgets do not show it one by one. On reconnect, Signal K sends its cached values, stale ones included.
- **`WidgetDataDirective` → the widget's level.** The directive counts (through `WidgetStalenessTracker`, `core/utils/`), per widget, the paths it uses and which are stale (`staleness()`: `none`, `partial`, `all`, and for `all` the last good reading). A path counts once the widget's callback has taken it without returning `false`; a widget returns `false` for a path it does not show or a value that never changes (a name, a rating). When the callback changes (new options), the directive replays each path's last update so the widget decides again. Counts change only when a path flips; the hot path allocates nothing.
- **`WidgetHost2Component` → the card.** When the level is `all`, the host marks the card, outside the widget's content: it greys the content (the same rule as `[kipStale]`), and `WidgetStaleOverlayComponent` draws the stale marker along the card's edge and one line in the card's bottom padding, *No data · 14 min ago*. The host provides the widget's outermost `StaleGroup`, marked at that level, so the markers inside step back and the card carries the only one. The edit veil stays on top, and touches pass through. A widget shows `partial` itself, path by path, from `update.staleness`.
- **Partial: a stale reading among fresh ones** (`widget-kit/stale/`). The widget keeps the last good value (`shownValue(update)`) and marks the element that shows it with `[kipStale]="staleness"`; the element and everything in it take Material's disabled colour and a marker in the error colour shows beside it. `kipStaleGroup` on a container (a device row, a card) takes the marker when all the readings in it are stale, so one marker shows for the smallest part that is all stale. Groups are found through dependency injection (`StaleGroup`), not the DOM: a reading joins its nearest group, across child components too, and groups nest up to the host's. So a template's readings join the group where the template is declared, unless `ngTemplateOutlet` gets the group's injector. The look is tokens and rules on Material roles in `styles-common/_stale-data.scss` (`docs/widget-styling.md`, Stale data). A device widget keeps each reading's staleness in its snapshot with `withStaleness()`.
- **Charts.** `DatasetStreamService` adds no point while a value has no reading (`null`), is stale, or the stream is lost: the chart leaves a gap. A chart widget reads its dataset with `WidgetDataDirective.observeDataset()`, which also counts the dataset's source path, so a chart whose data is all stale gets the stale card like any widget.

## Input and actions

Gestures, keys and buttons often ask for the same action. Each part answers one question:

| Part | Question | Where |
| --- | --- | --- |
| Input | What did the user do? | `GestureDirective`, `EmbeddedPageDirective` over a page in an iframe, the browser's key, click and close request events |
| Binding | What does it mean here? | templates for gestures and buttons, the table in `ShortcutsService` for keys and close requests, `EmbeddedPageDirective` for swipes over a page in an iframe |
| Action | Is it allowed now, and what changes? | the service that owns the state: `SidebarsService`, `DashboardService`, `AppService`, `ScreenService` |
| Display | What is shown? | components, from the signals of the services |

- Where a rule goes: if it holds whatever asks for the action, it is in the action ("the dashboard does not change in edit mode"). If not, it is in the binding.
- A gesture or a button has a place on the screen, a key does not. Each shortcut therefore has a scope: `dashboard` (a dashboard is shown, with no dialog or menu over it) or `anywhere`. A new shortcut is a line in the table.
- Tests stop at these limits. Input: real events, and what is recognized. Binding: a gesture or a key with fake services, and which action is asked for. Action: a call to the service, its rules and its new state. Display: a state, and what is on the screen. A few tests go through the whole chain (`session-shell.component.spec.ts`). When one change breaks tests in several parts, a responsibility has leaked.

### Gestures and side bars

- `GestureDirective` (`kipGestures`) recognizes swipes, long presses and double taps. They are Angular outputs only. A DOM event of the same name would call each template listener a second time, because Angular listens to both.
- It follows the pointer on the window, not on its host. A fast drag leaves the host before its first move is seen, and the long press would then go off in the middle of the drag.
- A long press or a double tap takes the click of its touch, which would land on what it opens. A host therefore turns them on only while they do something: on a locked dashboard, every tap belongs to the controls of the widget.
- Whatever drags (gridstack, the dashboard tiles in Settings) sets `DragStateService.isDragging`. The directive recognizes nothing meanwhile, so the components need no checks of their own.
- A long press opens its menu while the pointer is still down. The drag that the same press had started must be ended, or the item follows the pointer behind the menu: `cancelPendingWidgetMove()` for widgets, `DashboardsEditorComponent` for the tiles.
- `blockBrowserSwipes()` keeps the browser's own swipes (history, reload) from acting on KIP. `AppComponent` calls it for KIP's window, `EmbeddedPageDirective` for each page in an iframe. Safari, also as an installed app, decides on back and forward when the finger touches the screen, not when it moves: there, a touch that starts very near a side of the screen is refused, and makes no click.
- The close requests of the browser (the back gesture and button of Android, Escape on a computer) close what is in front, as in an Android app: the dialog or menu, with a tap on its backdrop, else the side bar. `ShortcutsService` binds them with the keys: it keeps a `CloseWatcher` only while something is open, so that with nothing open, back still goes to the dashboard shown before. Safari has no `CloseWatcher` and keeps its behaviour.
- `SidebarsService` holds the state of the two side bars. Swipes, keys, the notification badge and the pages in iframes all go through it.
- Swipes left and right open the side bars on a dashboard, and close or switch a bar that is open on any page: `SidebarsService.swipesEnabled`, bound to `enableSwipes` on the side bars' host in `session-shell.component.html`. The other pages take no swipes. A drag there belongs to the page (text fields, sliders, scrolling), and each page has its own close button. The root host still keeps the browser's text selection and long press menu away on every page.

### Keyboard focus

- Tab follows the order of the DOM: no positive `tabindex`, and no CSS that shows a control somewhere other than its place in that order.
- The content of a page, after its header, carries `kipPageContent` (`kip-ui/shared/page-content/`): the main landmark, named by the page title. It takes the focus when the page opens, so the first Tab goes to the first control of the page; the buttons of the header stay one Shift+Tab away. A field never takes the focus by itself: a tablet would show its keyboard.
- A panel that opens beside the content (the side bars, the details of the Data Inspector) takes the focus, and gives it back to what opened it when it closes: the `autoFocus` of the Material drawer.
- A group of choices with one selected (the dashboard icons) is one Tab stop, and the arrows move the choice inside it (`role="radiogroup"`).

### Pages in iframes

The events of a page in an iframe never reach KIP's window. `EmbeddedPageDirective` (`kipEmbeddedPage`, in `widget-kit/embedded-page/`) goes on the iframe of every widget that shows a page: Embed, Freeboard-SK, which is also the Chartplotter panel, and the two Anchor Alarms.

- KIP keeps its swipes and its shortcuts, whether the page has the focus or not. All other input is for the page: taps, drags, zoom, scroll and text. The user never has to know where the focus is.
- At each load, the directive listens to the window of the iframe, before the page does. Nothing is added to the page.
- Keys go to the table in `ShortcutsService`, the same as everywhere. The page does not receive the ones that KIP takes.
- A swipe starts in a band along the edges of the page, as the system gestures of phones do, and goes in any direction. A movement that starts anywhere else is the page's: in the middle, a quick drag of a map and a swipe are the same movement, and no speed or distance tells them apart. The width of the band is a constant at the top of the directive; the distance and duration of a swipe are those of the whole of KIP, per type of pointer (`swipeLimitsFor()` in `GestureDirective`).
- The browser takes a finger to scroll even when there is nothing to scroll, and cancels the pointer. The directive prevents that for a movement from an edge.
- `swipes` turns the swipes off, not the shortcuts. The Chartplotter panel uses it for its option in Settings.
- The browser keeps KIP out of a page from another origin: no swipes and no shortcuts over it. The directive is the one place that detects it (`isOutOfReach`), at each load, because a link can lead to another origin.

## App lifecycle and screen

- The browser hides KIP when the user switches app or tab, locks the screen or when the device sleeps. It may then slow down, freeze or suspend KIP, and close its connections. `AppLifecycleService` is the one place that listens: `visible` says whether KIP is shown, and `resumed$` says when it comes back and how long it was hidden. The services that must catch up follow it: `ConnectionStateMachine` reconnects the WebSocket, `InternetReachabilityService` checks again, `ScreenService` asks again to keep the screen on.
- `ScreenService` owns fullscreen and keeping the screen on. KIP keeps the screen on while it is fullscreen. By itself (`autoWakeLock`), unless the user disabled it in Settings > Display, it also keeps the screen on while it is installed as an app (`isInstalledApp()`, read at start) and in a browser that cannot go fullscreen (Safari on iPhone), where the user has no other way to ask for it. In an iframe, the page around KIP owns both.
- `ScreenWakeLock` uses the browser's Screen Wake Lock, which exists only in a secure context (HTTPS or `localhost`). Over plain HTTP, the no-sleep library plays a hidden video instead, which not every browser counts as activity.
- The browser takes the lock back when KIP is hidden: `ScreenService` asks again when KIP comes back.
- Browsers play sounds and keep the screen on only after the user touched the page (a tap, a click or a key press; on an iPhone, the end of a drag does not count); Safari wants it for the first wake lock of a page. A service the browser refused tells `UserActivationService` what waits (`request('sound' | 'screen')`): `ScreenService` and `SoundService`. `AppComponent` shows one pinned toast for all of it, and at the next touch `activated$` tells them to try again, during the touch. `activated$` also tells them at the first touch of the page: Safari starts the audio only during a touch, even after one, so `SoundService` starts it then for the sounds that come later. On a phone or a tablet, the toast also shows from the start until the first touch, for the sounds when they are on and for the screen when KIP keeps it on by itself. A computer gets it only when a service is refused: a display without touch could never close it. One touch serves them all, and each service stays in its domain. A request refused during a touch is refused for another reason (low battery): the service then does not ask the user again.

## Sounds

- `SoundService` plays every sound of KIP through one Web Audio context, created at the first sound; sound files load at their first use, once. Web Audio starts once for all sounds (one touch), its volumes work on iOS (an audio element's do not), and its loops play without a gap.
- App sounds: toast sounds (`play()`), widget beeps (`beep()`) and chimes (`chime()`): short note sequences, synthesized rather than loaded, so the connection-lost chime plays even when the server that serves the sound files is gone. `AppComponent` plays one chime when the live connection drops (`ConnectionStateMachine.dataStreamLost`) and one when it is back. The service silences them when the user disables all sounds or mutes the KIP system sounds (Settings > Notifications); a widget checks only its own option (`playBeeps`).
- Alarm sounds: `NotificationsService` decides which one loops (`loop()`), from the notification states and the user's mute settings. Muting the KIP system sounds leaves them on. On iOS, the audio plays as media while an alarm loops, through the silent switch; otherwise it mixes with other apps and follows the switch.
- A short sound that the browser holds back is dropped; a loop starts at the user's touch.
- `SoundService` and `ScreenService` live as long as the app, and they never read the configuration: `SettingsSyncService` hands them the user's sound and wake lock settings as plain values, once the session has read them, so they keep nothing of a user's session. Until then, they play nothing and keep the screen on only in fullscreen.

## AI assistant setup (Claude Code)

- `CLAUDE.md` holds the rules Claude always loads; `.claude/rules/` holds rules that load per area; `.claude/skills/` holds step-by-step guides.
- The Angular rules in `CLAUDE.md` are adapted from Angular's best-practices guide (https://angular.dev/ai/develop-with-ai). They stay in `CLAUDE.md`, rather than being left to the MCP `get_best_practices` tool, because `CLAUDE.md` is always loaded and Kip differs from the generic guide in a few places (no `NgOptimizedImage`, external templates, Reactive forms kept).
- `.claude/skills/angular-developer/` is a copy of the official skill from https://github.com/angular/skills, taken at Angular 22.
- `.mcp.json` starts the Angular CLI MCP server (https://angular.dev/ai/mcp) in `--read-only` mode, mainly for `search_documentation`.
- On each Angular major upgrade: compare `get_best_practices` with the Angular section of `CLAUDE.md`, and refresh `angular-developer` from https://github.com/angular/skills.
