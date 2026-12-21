# KIP Plugin – Displays API

Base path for plugin routes: `/plugins/kip`

## Repo notes

- `kip-plugin/` contains the TypeScript source for the Signal K server plugin.
- The root-level `plugin/` folder (if present) is build output/packaging and is intentionally ignored by git.

## History architecture (SQLite-only reads)

- History reads come through the Signal K History API (`/signalk/v2/api/history/values`, `/paths`, `/contexts`), where the plugin registers as provider `kip`. They are served from SQLite only.
- The provider is a reduced History API made for KIP's own series, not a general store. A `sourceRef` on a path (`path:method|sourceRef`) keeps only the rows recorded for a series set to that source; without one, all rows of the path. `sourcePolicy` is not supported (ignored).
- Each series stores its own copy of a sample, so several widgets on the same path and source store it several times. Reads keep one row per time and source, so methods that count samples (`sma`, bucket averages) are not skewed.
- In-memory state is metadata-only for runtime matching/routing (series definitions and stream subscription logic), not a query engine.
- Live samples are buffered in memory only as a short write queue before periodic flush to SQLite.
- If SQLite is unavailable, history and series APIs return an error response instead of falling back to in-memory history.

## Endpoints

- GET `/plugins/kip/displays`
  - Returns: `[{ displayId: string, displayName: string | null }]`

- GET `/plugins/kip/displays/{displayId}`
  - Returns: the display's screens array from `self.displays.{displayId}.value.screens` (or `null`).

- PUT `/plugins/kip/displays/{displayId}`
  - Body: arbitrary JSON object to store under `self.displays.{displayId}` (or `null` to clear).
  - Returns: `{ state: "SUCCESS", statusCode: 200 }` on success.

- GET `/plugins/kip/displays/{displayId}/screenIndex`
  - Returns: `number | null` – the display's currently active screen index.

- PUT `/plugins/kip/displays/{displayId}/screenIndex`
  - Body: `{ "screenIdx": number | null }`
  - Sets: `self.displays.{displayId}.screenIndex`
  - Returns: `{ state: "SUCCESS", statusCode: 200 }` on success.

- GET `/plugins/kip/displays/{displayId}/activeScreen`
  - Returns: `number | null` – the requested screen index for a remote-controlled change.

- PUT `/plugins/kip/displays/{displayId}/activeScreen`
  - Body: `{ "screenIdx": number | null }`
  - Sets: `self.displays.{displayId}.activeScreen`
  - Returns: `{ state: "SUCCESS", statusCode: 200 }` on success.

## Display paths and stale data detection

A display, its screen index and its requested screen are written once and stand until the next write. The first time the plugin writes each of `displays.{displayId}`, `displays.{displayId}.screenIndex` and `displays.{displayId}.activeScreen` in a session, it declares the path event-driven with `setDefaultMetadata(path, { updateContract: 'event' })`. Signal K's Stale Data Detection (server 2.31+, off by default) then never times these paths out. The server stores the declaration, so it holds across restarts; a value the user sets in the path's metadata still wins.

## Examples

- List displays

```sh
curl -s http://localhost:3000/plugins/kip/displays | jq
```

- Read a display entry

```sh
curl -s http://localhost:3000/plugins/kip/displays/<displayId> | jq
```

- Set a display entry

```sh
curl -s -X PUT \
  -H 'Content-Type: application/json' \
  -d '{"displayName":"Mast"}' \
  http://localhost:3000/plugins/kip/displays/<displayId>
```

- Get active screen

```sh
curl -s http://localhost:3000/plugins/kip/displays/<displayId>/activeScreen
```

- Get current screen index

```sh
curl -s http://localhost:3000/plugins/kip/displays/<displayId>/screenIndex
```

- Set active screen

```sh
curl -s -X PUT \
  -H 'Content-Type: application/json' \
  -d '{"screenIdx":1}' \
  http://localhost:3000/plugins/kip/displays/<displayId>/activeScreen
```

- Set current screen index

```sh
curl -s -X PUT \
  -H 'Content-Type: application/json' \
  -d '{"screenIdx":1}' \
  http://localhost:3000/plugins/kip/displays/<displayId>/screenIndex
```

Notes:
- Replace `<displayId>` with the KIP instance UUID under `self.displays`.
- If your Signal K server requires auth, include cookies or bearer token accordingly. Reading (`GET`) needs any signed-in user or device; changing displays or history series (`PUT`, `POST`, `DELETE`, including `/series/reconcile`) needs Read/Write or Admin.
- When SQLite is unavailable, history and series endpoints can return `503` until storage is available.

Runtime requirements:
- History capture requires node:sqlite (Node 22.5.0+).
- Check Signal K documentation to confirm the supported Node version before attempting a manual upgrade.
- Signal K does not yet support Node 24.

Terminology:
- `screenIndex` is the current active dashboard index for the display.
- `activeScreen` is a "request" path used to tell a remote-controlled display to switch.
