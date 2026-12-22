---
paths:
  - "src/app/core/services/*-api-client.service*.ts"
  - "src/app/core/services/signalk-*.ts"
  - "src/app/core/services/notifications.service*.ts"
  - "src/app/core/interfaces/signalk-*.ts"
  - "src/app/widgets/autopilot/**"
  - "src/app/widget-config/select-autopilot/**"
  - "src/app/kip-ui/menus/menu-notifications/**"
---

# Signal K API rules

- One client per API in `core/services/`, on `SignalKV2ApiService`. applicationData has only a v1 API: `ApplicationDataApiClientService` builds its URL beside the v1 one (`applicationDataUrlBesideV1`) and sends every write through its queue. A client never throws: return `ISkHttpResult`; callers show `error.message` (the server's text).
- Each client owns its API's "provider active" rule (History 501, Autopilot `{}`, Notifications 501). Do not put it in the base.
- Notifications: receive on the WebSocket; act through `NotificationsApiClientService` by `value.id`; enable actions from `value.status` (`notificationActions()`). No V1 PUT on `notifications.*`. No `id`: no action.
- Autopilot: V2 through `AutopilotApiClientService`. Mode changes go through `selectMode()` (modes + engaged state, or states as modes); list choices with `steeringModes()`; never `POST engage` after a mode change. V1 PUTs only for `apiVersion: 'v1'`.
- Units: convert from the unit the path's metadata gives (`@signalk/path-metadata`); battery capacities are charge (`C`), shown in Ah.
- Live tests against a server go in a temporary spec, deleted after the run; never commit one.
