---
paths:
  - "kip-plugin/**"
  - "src/app/core/contracts/**"
  - "src/app/core/services/plugin-config-client.service*.ts"
  - "src/app/core/services/kip-series-api-client.service*.ts"
  - "src/app/core/services/history-api-client.service*.ts"
---

# Plugin and contract rules

## What the plugin is

- A Signal K server plugin in `kip-plugin/src/`, compiled to CommonJS into `plugin/` (`npm run build:plugin`). `plugin/` is generated and git-ignored: never edit it. The npm package ships `plugin/`.
- It serves, under `/plugins/kip/`: the display remote-control API and the history series API (series definitions and reconcile). It also publishes AIS target status into Signal K. `kip-plugin/README.md` and `kip-plugin/src/openApi.json` describe the endpoints; keep them in step with the code.
- History reads go through the Signal K History API, where the plugin registers as provider `kip` when enabled. The provider serves KIP's series only: honour `sourceRef` (rows of a series set to that source); `sourcePolicy` is not supported.
- Reads keep one row per path, time and source: each series stores its own copy of a sample.
- History is stored with Node's built-in SQLite in the Signal K server data directory. No native database dependencies. Data written by an earlier version must stay readable.

## Compatibility

- The plugin HTTP API, the reconcile contract and the Signal K paths it publishes stay backward compatible. Older KIP clients, saved dashboards and stored series must keep working. A breaking change is deliberate, versioned in `openApi.json` and called out.

## Shared contract

- The series contract has one source: `kip-plugin/src/kip-series-contract.ts`. The app re-exports it from `src/app/core/contracts/`. Edit the plugin file, then run both `npm test` and `npm run test:plugin`.
- Plugin tests run against the built `plugin/` output, so `test:plugin` builds first.

## Types and boundaries

- `contracts/` holds stable contracts shared between app modules or across the app/plugin boundary (series contract, electrical family and chart contracts). `interfaces/` holds widget config shapes and app-internal types.
- Plugin configuration from the app goes through `PluginConfigClientService`.
- The app avoids new CommonJS dependencies unless `angular.json` allows them on purpose. This does not apply to the plugin, which is CommonJS by design.
