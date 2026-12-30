---
paths:
  - "src/app/core/**"
---

# Core rules

## Services

The services of `core/` are in one folder per subject, with their directives, guards, helpers and tests:

| Folder | Subject |
| --- | --- |
| `platform/` | What KIP runs on, the browser, its system and its screen: page visibility, screen, sounds, first touch, versions |
| `theme/` | How KIP looks: theme and its colours, night mode, brightness, size of the widget titles |
| `signalk/` | The link to the server: connection, WebSocket stream, subscription, PUT requests, base of the REST calls, autopilot client |
| `session/` | Startup, sign-in, SSO and device access |
| `config/` | KIP's configuration and its files on the server. `upgrade/` converts the configurations saved by earlier versions |
| `data/` | The values received: paths, units, AIS targets; and the timers |
| `dashboard/` | Dashboards, widget editing, remote control of dashboards |
| `widget/` | What KIP must know of a widget: what it declares (`WidgetDefinition`, options, paths), the type of its config, the service that lists and loads the widgets. What gives a widget its config and data is in `widget-kit/runtime/` |
| `history/` | History API, series reconciliation, datasets |
| `notifications/` | Signal K notifications, the emergencies and the floating button |
| `plugin/` | Configuration of the server's plugins, and what KIP needs from one of them (Derived Data) |
| `input/` | What the user does: gestures, keyboard shortcuts, the browser's own swipes |
| `ui/` | What opens or drives KIP's interface: dialogs, toasts, side bars |

No folder is named after a kind of Angular file (`directives/`, `pipes/`, `guards/`). `utils/` keeps only what has no subject and serves more than the widgets: a helper that only widgets use goes in `widget-kit/`.

A new service goes in the folder of its subject, and so does the client of an API that serves one subject. The folder says nothing of a service's lifetime: `SESSION_SERVICES` lists those that belong to the session.

## App and session

- A service of the app never injects one of the session. The session hands it plain values (`SettingsSyncService`); route guards reach the session through `SessionScopeService.injector()`. Unit tests do not show the mistake, because `src/test-providers.ts` puts both in one injector: KIP fails when it runs, with `NG0201`.
- What KIP sends on its own checks `canWrite` or `isAdmin` first (`AuthenticationService`).

## Types: `interfaces/` vs `contracts/`

Both folders stay; do not merge them.
- `interfaces/`: what the widgets and KIP share (`widgets-interface.ts`) and app-internal types.
- `contracts/`: stable contracts shared between app modules or with the plugin (series contract, electrical family contracts).
