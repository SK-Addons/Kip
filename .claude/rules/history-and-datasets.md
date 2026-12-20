---
paths:
  - "src/app/core/services/dashboard*.ts"
  - "src/app/core/services/dataset-stream.service*.ts"
  - "src/app/core/services/history-*.ts"
  - "src/app/core/services/kip-series-api-client.service*.ts"
  - "src/app/core/services/widget-dataset-orchestrator.service*.ts"
  - "src/app/kip-ui/dashboard/dashboard/**"
  - "src/app/kip-ui/widget-host/widget-history-chart-dialog/**"
  - "src/app/core/contracts/electrical-history-chart.contract.ts"
---

# History series and dataset rules

Implementation detail: skills `kip-dataset-orchestration` and `kip-history-series-reconcile`.

Datasets
- Only `WidgetDatasetOrchestratorService` creates, edits or removes datasets. Widgets and dashboard flows call its helpers.
- Cleanup is by owner widget UUID (`uuid` and `uuid-*`), and ownership includes widgets nested in groups. No selector- or label-specific cleanup branches, including at startup.

Series reconciliation
- Pipeline: `DashboardService` → `DashboardHistorySeriesSyncService` → `KipSeriesApiClientService` → `/plugins/kip/series/reconcile`. Reconcile payloads are built only in the sync and API client services.
- Reconcile is declarative: each call sends the full desired set of series from all dashboards (group children included), and the plugin deletes what is missing. A partial set deletes series.
- Keep the plugin endpoint contract (`kip-series-contract.ts`) stable.

History reads
- Only through `HistoryApiClientService`. It sends `provider=kip` when the KIP plugin is a registered provider, otherwise no `provider` (server default). Never set the server's default provider.
- A widget's specific source goes as `|sourceRef` through `withHistorySource()`; `default` sends none.

History mapping
- History values → chart datapoints only in `HistoryToChartMapperService`. No ad hoc mapping in chart consumers.

Widget history dialog
- Read-only consumer: no dataset writes and no reconcile orchestration in the dialog.
- Wildcard/template expansion is deterministic: repeated loads give the same dataset order.
- Dual-axis charts (electrical widgets, see `electrical-history-chart.contract.ts`): metric → axis mapping is explicit; metric sets the colour, series order sets solid/dashed; line, legend and tooltip use the same stroke style; each axis title uses its metric colour.
- Adding dual-axis support to another widget type needs contract, dialog and regression tests together.
- Fallback for unresolved or wildcard paths stays explicit and tested.
