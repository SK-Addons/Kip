---
paths:
  - "src/app/core/history/**"
  - "src/app/core/dashboard/dashboard.service*.ts"
  - "src/app/kip-ui/dashboard/dashboard/**"
  - "src/app/kip-ui/widget-host/widget-history-chart-dialog/**"
---

# History series and dataset rules

To change which datasets KIP records, or give one to a widget: skill `kip-dataset-orchestration`. To change the reconcile, the history mapping or the history dialog: skill `kip-history-series-reconcile`.

Datasets
- Datasets are derived, not saved: `WidgetDatasetOrchestratorService.wanted` computes them from the widgets of all dashboards (group children included; the edited dashboard counts with its draft, `DashboardService.draft`), and `DatasetStreamService` starts, stops or restarts them to match. Nothing else starts or stops a dataset.
- A widget's datasets carry its UUID (`uuid`, or `uuid-*` for several). A widget that keeps a chart or trend gets its datasets from one case of `datasetsForWidget()`, keyed by widget type; it only reads them (`DatasetStreamService.datasets`, `observeDataset()`) and builds its chart when its dataset appears or starts again.

Series reconciliation
- Pipeline: `DashboardService` → `DashboardHistorySeriesSyncService` → `KipSeriesApiClientService` → `/plugins/kip/series/reconcile`. Reconcile payloads are built only in the sync and API client services.
- Reconcile is declarative: each call sends the full desired set of series from all dashboards (group children included), and the plugin deletes what is missing. A partial set deletes series.
- Keep the plugin endpoint contract (`kip-series-contract.ts`) stable.

History reads
- Only through `HistoryApiClientService`. It sends `provider=kip` when the KIP plugin is a registered provider, otherwise no `provider` (server default). Never set the server's default provider.
- A path goes without its `self.` prefix, through `historyPath()` (`kip-series-contract.ts`, shared with the plugin).
- A widget's specific source goes as `|sourceRef` through `withHistorySource()`; `default` sends none.

History mapping
- History values → chart datapoints only in `HistoryToChartMapperService`. No ad hoc mapping in chart consumers.

Widget history dialog
- Read-only consumer: no dataset writes and no reconcile orchestration in the dialog.
- Which series it shows comes from `WidgetHistorySeriesService`: `seriesOf()` for the widget host, `concreteSeries()` for templates and wildcards; and their values from `valuesOf()`. The dialog only orders, converts to the display unit and draws them.
- Wildcard/template expansion is deterministic: repeated loads give the same dataset order.
- Dual-axis charts (electrical widgets, see `electrical-history-chart.contract.ts`, beside the dialog): metric → axis mapping is explicit; metric sets the colour, series order sets solid/dashed; line, legend and tooltip use the same stroke style; each axis title uses its metric colour.
- Adding dual-axis support to another widget type needs contract, dialog and regression tests together.
- Fallback for unresolved or wildcard paths stays explicit and tested.
