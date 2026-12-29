---
name: kip-history-series-reconcile
description: "Change the history series KIP asks its plugin to record (reconcile), how history values become chart datapoints, or the widget history dialog."
---

# KIP History Series Reconcile

## Where the change goes

| To change | Edit |
| --- | --- |
| Which series are recorded | `seriesForWidget()` (`widget-series.util.ts`); when they are sent, `DashboardHistorySeriesSyncService` |
| How they are sent to the plugin | `KipSeriesApiClientService`; a change of the contract is made in the app and the plugin together |
| Which series a widget's history shows, how a template or wildcard becomes one series per device, and how their values are read | `WidgetHistorySeriesService` |
| Which metrics are recorded and shown for an electrical family | `ELECTRICAL_METRICS` (`kip-plugin/src/kip-series-contract.ts`), for the app and the plugin; the axis of a new one in `electrical-history-chart.contract.ts`, beside the dialog |
| How history values become datapoints | `historyPoints()` (`history-points.util.ts`) |
| How the history dialog draws them | the dialog; axes and metrics in `electrical-history-chart.contract.ts`, beside it |

Keep the dialog's style and series order in one place, used for every widget type.

## Regression tests

Reconcile:
- The payload holds the series of all dashboards, group children included.

History dialog, for each widget type the change reaches:
- Each metric is on its axis (dual-axis widgets).
- The series order is the same after each wildcard or template expansion.
- Each metric keeps its colour across several devices.
- Series order sets solid or dashed lines across several devices.
- The legend and the tooltip use the stroke style of their dataset.
- The fallback works when no concrete path is available.
