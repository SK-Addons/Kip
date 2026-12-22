import { Injectable, inject } from '@angular/core';
import { DatasetStreamService, IDatasetServiceDatasetConfig, TimeScaleFormat } from './dataset-stream.service';
import { SettingsService } from './settings.service';
import { ConfigService } from '../config/config.service';
import { IWidgetSvcConfig } from '../interfaces/widgets-interface';
import { GridStackWidget } from 'gridstack';

/** First config version where every dataset belongs to a widget (see ConfigurationUpgradeService). */
const WIDGET_OWNED_DATASETS_CONFIG_VERSION = 12;

@Injectable({
  providedIn: 'root'
})
export class WidgetDatasetOrchestratorService {
  private readonly dataset = inject(DatasetStreamService);
  private readonly settings = inject(SettingsService);
  private readonly config = inject(ConfigService);

  /**
   * Ensures Data Chart dataset configuration exists and stays in sync with widget settings.
   *
   * @param {string} widgetUuid Widget UUID used as dataset UUID.
   * @param {IWidgetSvcConfig} cfg Data Chart widget configuration.
   * @param {string | undefined} signature Stable signature used as dataset label.
   * @returns {void}
   *
   * @example
   * lifecycle.syncDataChartDataset('widget-1', cfg, 'path|unit|source|minute|10');
   */
  public syncDataChartDataset(widgetUuid: string, cfg: IWidgetSvcConfig, signature: string | undefined): void {
    const path = typeof cfg?.datachartPath === 'string' ? cfg.datachartPath.trim() : '';
    if (!path) {
      return;
    }

    const source = typeof cfg?.datachartSource === 'string' && cfg.datachartSource.trim().length > 0
      ? cfg.datachartSource.trim()
      : 'default';
    const timeScale = cfg?.timeScale as TimeScaleFormat;
    const period = Number(cfg?.period ?? 0);
    const label = signature ?? '';

    this.upsertDataset({
      uuid: widgetUuid,
      path,
      source,
      timeScale,
      period,
      label,
      serialize: true,
      editable: false
    });
  }

  /**
   * Ensures Numeric mini-chart backing dataset exists and matches path/source. The dataset is
   * persisted: it records from startup, whichever dashboard is shown, and is removed with its widget.
   *
   * @param {string} widgetUuid Widget UUID used as dataset UUID.
   * @param {string} path Signal K path.
   * @param {string} source Signal K source.
   * @returns {void}
   *
   * @example
   * lifecycle.syncNumericMiniChartDataset('widget-2', 'navigation.speedOverGround', 'default');
   */
  public syncNumericMiniChartDataset(widgetUuid: string, path: string, source: string): void {
    const normalizedPath = typeof path === 'string' ? path.trim() : '';
    if (!normalizedPath) {
      return;
    }

    const normalizedSource = typeof source === 'string' && source.trim().length > 0
      ? source.trim()
      : 'default';

    this.upsertDataset({
      uuid: widgetUuid,
      path: normalizedPath,
      source: normalizedSource,
      timeScale: 'minute',
      period: 0.2,
      label: `simple-chart-${widgetUuid}`,
      // Persisted and started at boot, so it keeps recording while another dashboard is shown.
      serialize: true,
      editable: false,
      // Most values change less often than the 100 ms of so short a window: the line would be drawn as steps.
      sampleTime: 500
    });
  }

  /**
   * Ensures Windtrends direction and speed datasets exist and match current timescale.
   *
   * @param {string} widgetUuid Widget UUID used to derive dataset UUIDs.
   * @param {TimeScaleFormat} timeScale Window timescale for both wind datasets.
   * @returns {void}
   *
   * @example
   * lifecycle.syncWindTrendsDatasets('widget-wind-1', 'Last 30 Minutes');
   */
  public syncWindTrendsDatasets(widgetUuid: string, timeScale: TimeScaleFormat): void {
    if (!timeScale || String(timeScale).trim().length === 0) {
      return;
    }

    this.upsertDataset({
      uuid: `${widgetUuid}-twd`,
      path: 'self.environment.wind.directionTrue',
      source: 'default',
      timeScale,
      period: 30,
      label: `windtrends-${widgetUuid}`,
      serialize: true,
      editable: false
    });

    this.upsertDataset({
      uuid: `${widgetUuid}-tws`,
      path: 'self.environment.wind.speedTrue',
      source: 'default',
      timeScale,
      period: 30,
      label: `speedtrends-${widgetUuid}`,
      serialize: true,
      editable: false
    });
  }

  /**
   * Removes a dataset when it exists.
   *
   * @param {string} datasetUuid Dataset UUID.
   * @param {boolean} [serialize=false] Persist removal to settings when true.
   * @returns {void}
   *
   * @example
   * lifecycle.removeDatasetIfExists('widget-2', false);
   */
  public removeDatasetIfExists(datasetUuid: string, serialize = false): void {
    this.dataset.removeIfExists(datasetUuid, serialize);
  }

  /**
   * Removes all datasets owned by a widget UUID.
   *
   * Ownership rules:
   * - direct dataset UUID match (`ownerWidgetUuid`)
   * - composite child dataset UUID prefix (`ownerWidgetUuid-*`)
   *
   * @param {string} ownerWidgetUuid Widget UUID owning one or more datasets.
   * @param {boolean} [serialize=true] Persist removals to settings when true.
   * @returns {void}
   *
   * @example
   * lifecycle.removeOwnedDatasets('widget-abc', true);
   */
  public removeOwnedDatasets(ownerWidgetUuid: string, serialize = true): void {
    this.removeOwnedDatasetsForNodes([{ id: ownerWidgetUuid }], [], serialize);
  }

  /**
   * Removes all datasets owned by the given grid nodes, including widgets nested in
   * group widgets (`subGridOpts.children`, at any depth). Owner UUIDs that still appear
   * in `nodesInUse` (e.g. other dashboards) are kept. Settings are saved once.
   *
   * @param {GridStackWidget[]} nodes Grid nodes being removed, e.g. a deleted group widget.
   * @param {GridStackWidget[]} [nodesInUse=[]] Grid nodes that stay, whose datasets must survive.
   * @param {boolean} [serialize=true] Persist removals to settings when true.
   * @returns {void}
   *
   * @example
   * lifecycle.removeOwnedDatasetsForNodes(
   *   [{ id: 'group-1', subGridOpts: { children: [{ id: 'chart-1' }] } }],
   *   otherDashboardsWidgets
   * );
   */
  public removeOwnedDatasetsForNodes(nodes: readonly GridStackWidget[], nodesInUse: readonly GridStackWidget[] = [], serialize = true): void {
    const ownersInUse = this.collectOwnerUuids(nodesInUse);
    const removedOwners = [...this.collectOwnerUuids(nodes)].filter(ownerUuid => !ownersInUse.has(ownerUuid));
    const toRemove = this.dataset.list()
      .filter(datasetConfig => removedOwners.some(ownerUuid => this.isOwnedBy(datasetConfig.uuid, ownerUuid)));

    this.removeDatasets(toRemove, serialize);
  }

  /**
   * Removes persisted datasets that no widget owns anymore. Owners are all widget UUIDs
   * on all dashboards, group children included; a dataset is owned when its UUID is an
   * owner UUID or starts with `<owner UUID>-`.
   *
   * Skipped while a configuration upgrade is pending and for configurations older than
   * version 12, where datasets can still be user-made rather than widget-owned.
   *
   * @returns {void}
   *
   * @example
   * // At startup, before datasets are awaited:
   * lifecycle.pruneOrphanDatasets();
   */
  public pruneOrphanDatasets(): void {
    if (this.config.status() === 'upgrade-required') {
      return;
    }
    if (this.settings.getAppConfig().configVersion < WIDGET_OWNED_DATASETS_CONFIG_VERSION) {
      return;
    }

    const ownerUuids = this.collectOwnerUuids(
      this.settings.getDashboardConfig().flatMap(dashboard => dashboard.configuration ?? [])
    );

    const orphans = this.dataset.list().filter(datasetConfig => !this.hasOwner(datasetConfig.uuid, ownerUuids));
    orphans.forEach(datasetConfig =>
      console.warn(`[WidgetDatasetOrchestratorService] Removing orphan dataset: uuid=${datasetConfig.uuid}, label="${datasetConfig.label}"`)
    );
    this.removeDatasets(orphans, true);
  }

  /** Removes datasets; when serializing, settings are saved once, with the last removal. */
  private removeDatasets(datasets: readonly IDatasetServiceDatasetConfig[], serialize: boolean): void {
    datasets.forEach((datasetConfig, index) => {
      this.dataset.removeIfExists(datasetConfig.uuid, serialize && index === datasets.length - 1);
    });
  }

  private collectOwnerUuids(nodes: readonly GridStackWidget[] | undefined, sink = new Set<string>()): Set<string> {
    (nodes ?? []).forEach(node => {
      const id = typeof node?.id === 'string' ? node.id.trim() : '';
      if (id) {
        sink.add(id);
      }
      this.collectOwnerUuids(node?.subGridOpts?.children, sink);
    });
    return sink;
  }

  private hasOwner(datasetUuid: string, ownerUuids: Set<string>): boolean {
    if (ownerUuids.has(datasetUuid)) {
      return true;
    }
    for (const ownerUuid of ownerUuids) {
      if (this.isOwnedBy(datasetUuid, ownerUuid)) {
        return true;
      }
    }
    return false;
  }

  private isOwnedBy(datasetUuid: string | undefined, ownerUuid: string): boolean {
    return datasetUuid === ownerUuid || !!datasetUuid?.startsWith(`${ownerUuid}-`);
  }

  private upsertDataset(input: {
    uuid: string;
    path: string;
    source: string;
    timeScale: TimeScaleFormat;
    period: number;
    label: string;
    serialize: boolean;
    editable: boolean;
    sampleTime?: number;
  }): void {
    const existing = this.dataset.getDatasetConfig(input.uuid);
    if (!existing) {
      this.dataset.create(
        input.path,
        input.source,
        input.timeScale,
        input.period,
        input.label,
        input.serialize,
        input.editable,
        input.uuid,
        input.sampleTime
      );
      return;
    }

    const needsUpdate =
      existing.path !== input.path
      || existing.pathSource !== input.source
      || existing.timeScaleFormat !== input.timeScale
      || existing.period !== input.period
      || existing.label !== input.label
      || existing.sampleTime !== input.sampleTime;

    if (!needsUpdate) {
      return;
    }

    const nextConfig: IDatasetServiceDatasetConfig = {
      ...existing,
      path: input.path,
      pathSource: input.source,
      timeScaleFormat: input.timeScale,
      period: input.period,
      label: input.label,
      editable: input.editable,
      ...(input.sampleTime && { sampleTime: input.sampleTime })
    };

    this.dataset.edit(nextConfig, input.serialize);
  }
}