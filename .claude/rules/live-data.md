---
paths:
  - "src/app/core/data/**"
  - "src/app/core/signalk/signalk-delta*"
  - "src/app/core/signalk/signalk-subscription*"
  - "src/app/core/signalk/signalk-requests*"
  - "src/app/core/signalk/connection-state-machine*"
  - "src/app/widget-kit/runtime/widget-data.directive*"
---

# Live data rules

## Values received

- `DataService` handles every value of every delta. Add no work per update: no walk over all the paths, no log. Fresh values share one frozen staleness object (`FRESH_STALENESS`).
- An object value is split into one path per property (`navigation.position.latitude`), except under `displays.*` (`DO_NOT_FLATTEN_PATHS` in `SignalKDeltaService`).
- Each call to `subscribePath()` is released by one `unsubscribePath()` (`finalize()`): the call itself counts, not the subscription to what it returns. The streams of a path tree need no `unsubscribePath()`; end your own subscription to them.
- A service that keeps a copy of received data also follows `pathsRemoved$`.
- Signal K decides when a value is stale: no timeout of KIP's own. Only AIS targets are removed by age. How it works: `docs/architecture.md`, Stale data.

## Connection

- `ConnectionStateMachine` decides when the WebSocket is tried again; `StartupRetryService` does it for the steps of the startup.
- `SignalKDeltaService` finds a silent connection that died, by asking the server for an answer. A silence alone is not a loss: a quiet server is normal.
- `SignalKSubscriptionService` decides what KIP receives, and opens the WebSocket again when that changes. No `subscribe` message.

## Commands (V1 PUT)

- `SignalkRequestsService.putRequest()` sends them. For a command of the user, pass `errorLabel`: the service then shows any refusal, so the caller shows none.
- Without `errorLabel`, the caller handles the answer (`subscribeRequest()`): 401, 403 and 405 show nothing to the user. The service still shows a 400 or an unexpected code.
