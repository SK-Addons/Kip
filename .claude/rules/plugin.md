---
paths:
  - "kip-plugin/**"
  - "src/app/core/contracts/**"
  - "src/app/core/services/plugin-config-client.service*.ts"
---

# Plugin and contract rules

- `kip-series-contract.ts` exists in `kip-plugin/src/` and `src/app/core/contracts/`; a change to one is a change to both, with tests on both sides (`npm test` and `npm run test:plugin`).
- Keep the plugin's HTTP API (`kip-plugin/src/openApi.json`) and the reconcile endpoint backward compatible. Older KIP clients and saved series must keep working.
- A type shared across the app/plugin boundary, or a stable external contract, goes in `contracts/`. A type for widget config or app internals goes in `interfaces/`.
- Plugin configuration from the app goes through `PluginConfigClientService`.
- No new CommonJS dependencies in the app unless the build config allows them on purpose.
