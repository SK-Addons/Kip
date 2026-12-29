---
name: kip-dataset-orchestration
description: "Change which datasets KIP records for its charts and trends, or give a chart, trend or minichart dataset to a widget (orchestrator, DatasetStreamService)."
---

# KIP Dataset Orchestration

## How a dataset changes

- `datasetsForWidget(uuid, type, cfg)` (`widget-dataset-orchestrator.service.ts`) is a pure function: a widget's config, with its type's defaults, gives the datasets it wants.
- A dataset starts again when its path, source, time scale, period, label or sample time changes; otherwise it keeps running. One that no widget wants any more stops by itself: write no cleanup code.
- `wanted` is empty until the configuration is ready.

## Adding a dataset to a widget

1. Add the widget type's `case` in `datasetsForWidget()`, with its UUID rule (`uuid`, or `uuid-<suffix>`), and a test.
2. For a chart widget, add its selector to `CHART_SERIES` (`kip-plugin/src/kip-series-contract.ts`), with the end of the series id of each of its datasets, in the order of its `case`. The app sends its series with these ids, and the plugin samples them as a chart's.
3. If a config key the dataset needs may be missing from saved configs, give it a default in that `case`, matching the widget's `DEFAULT_CONFIG`. The moving average covers a quarter of the window; for one that follows the data more closely, give `smoothingPeriod`, in datapoints (model: `widget-windtrends-chart`).
4. In the widget, read the dataset with a `computed` on `DatasetStreamService.datasets().get(uuid)`, and build the chart in an effect on it (it is a new object when the dataset starts again). Read the points with `WidgetDataDirective.observeDataset()`.
