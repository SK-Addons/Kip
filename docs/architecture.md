# KIP architecture notes

Background and rationale for KIP's architecture. The rules themselves are in `CLAUDE.md` and `.claude/rules/`; this file explains why they exist. Add new notes as dated sections rather than rewriting old ones.

## AI assistant setup (Claude Code)

- `CLAUDE.md` holds the rules Claude always loads; `.claude/rules/` holds rules that load per area; `.claude/skills/` holds step-by-step guides.
- The Angular rules in `CLAUDE.md` are adapted from Angular's best-practices guide (https://angular.dev/ai/develop-with-ai). They stay in `CLAUDE.md`, rather than being left to the MCP `get_best_practices` tool, because `CLAUDE.md` is always loaded and Kip differs from the generic guide in a few places (no `NgOptimizedImage`, external templates, Reactive forms kept).
- `.claude/skills/angular-developer/` is a copy of the official skill from https://github.com/angular/skills, copied 2026-07-03 (commit 82ef621b, Angular 22).
- `.mcp.json` starts the Angular CLI MCP server (https://angular.dev/ai/mcp) in `--read-only` mode, mainly for `search_documentation`.
- On each Angular major upgrade: compare `get_best_practices` with the Angular section of `CLAUDE.md`, and refresh `angular-developer` from https://github.com/angular/skills.

## 2026 Q1: history series and datasets

- **History series orchestration.** `DashboardService` → `DashboardHistorySeriesSyncService` → `KipSeriesApiClientService` → plugin `/plugins/kip/series/reconcile`. The dashboard knows which widgets exist, so it is the one place that can tell the plugin which series to keep. Widgets and dialogs never talk to the reconcile endpoint, which keeps the plugin's series list consistent with saved dashboards.
- **One dataset write-owner.** `WidgetDatasetOrchestratorService` creates, edits and removes datasets. Before this, several widgets and flows wrote datasets directly and cleanup missed some of them.
- **Cleanup by owner UUID.** A widget's datasets carry its UUID (`uuid`, or `uuid-*` for widgets with several datasets). Deleting a widget removes everything it owns with one rule. This replaced cleanup branches written per widget selector, which drifted each time a widget was added. Widget UUIDs must therefore stay stable.
- **Shared history mapping.** `HistoryToChartMapperService` turns history API values into chart datapoints. `DatasetStreamService` and the history dialog both use it, so charts and dialogs show the same data the same way.
- **Lifecycle sync helpers.** Chart and trend widgets keep their datasets in step with their config through `syncDataChartDataset`, `syncNumericMiniChartDataset` and `syncWindTrendsDatasets`.

## 2026 Q2: widget creation

- New widgets start from the Host2 schematic (`npm run generate:widget`, see `docs/widget-schematic.md`). Manual creation is kept for widgets with non-standard runtime or stream wiring.
- The workflow and its checks are in the `kip-widget-creation` skill; Host2 runtime patterns are in the `kip-host2-widget` skill.

## 2026 Q4: Modern UI

- Widgets moved from canvas and SVG to HTML layouts with shared KIP tokens, the KIP widget title and zone colours (Modern UI 1/7 to 7/7).
- Electrical widgets now offer several layouts per family (rows, cards, flow, rings...). AC Monitor and Inverter track devices by id; Charger and Solar stay source-aware. The Alternator is still on the old SVG card and is not listed in the widget list until it is redone.
