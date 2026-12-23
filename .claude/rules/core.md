---
paths:
  - "src/app/core/**"
---

# Core rules

## Services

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

## Types: `interfaces/` vs `contracts/`

Both folders stay; do not merge them.
- `interfaces/`: widget config shapes (`widgets-interface.ts`) and app-internal types.
- `contracts/`: stable contracts shared between app modules or with the plugin (series contract, electrical family and chart contracts).
