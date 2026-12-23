---
name: kip-dataset-orchestration
description: How KIP derives the datasets it records from the widgets (orchestrator wanted list, DatasetStreamService reconciling, widgets as readers), and how to add a dataset to a widget.
paths:
  - "src/app/core/history/widget-dataset-orchestrator.service*.ts"
  - "src/app/core/history/dataset-stream.service*.ts"
  - "src/app/core/history/dashboard-history-series-sync.service*.ts"
  - "src/app/core/dashboard/dashboard.service*.ts"
  - "src/app/kip-ui/dashboard/dashboard/**"
---

# KIP Dataset Orchestration

Use this skill when changing which datasets KIP records, or how a widget gets its chart data.
Rules live in `CLAUDE.md` and `.claude/rules/`; this skill adds implementation patterns.

## How it works

- `datasetsForWidget(uuid, type, cfg)` (`widget-dataset-orchestrator.service.ts`) is a pure function: a widget's config, with its type's defaults, gives the datasets it wants. One `case` per widget type that keeps a chart or trend.
- `WidgetDatasetOrchestratorService.wanted` applies it to every widget of every dashboard, group children included, with the edited dashboard replaced by its draft (`DashboardService.draft`). It is empty until the configuration is ready.
- `DatasetStreamService` follows `wanted`: new datasets start, missing ones stop, changed ones (path, source, time scale, period, label, sample time) start again; unchanged ones keep running. `datasets` exposes the running ones as a signal.
- Datasets are never saved: an older file's `app.dataSets` is ignored.

## Adding a dataset to a widget

1. Add the widget type's `case` in `datasetsForWidget()`, with its UUID rule (`uuid`, or `uuid-<suffix>`), and a test.
2. If a config key the dataset needs may be missing from saved configs, add its default to `DATASET_DEFAULTS`, matching the widget's `DEFAULT_CONFIG`.
3. In the widget, read the dataset with a `computed` on `DatasetStreamService.datasets().get(uuid)`, and build the chart in an effect on it (it is a new object when the dataset starts again). Read the points with `WidgetDataDirective.observeDataset()`.

## Avoid

- Starting, stopping or saving datasets from a widget, a dialog or a dashboard flow.
- Cleanup code: a widget or dashboard that goes takes its datasets with it, through `wanted`.
- Dataset ids that do not start with the owner widget's UUID.

## References

- `.claude/rules/history-and-datasets.md`
- `docs/architecture.md` (History series and datasets)
