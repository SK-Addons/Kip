import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { SignalKConnectionService } from './signalk-connection.service';
import { PluginConfigClientService } from './plugin-config-client.service';
import type { IKipSeriesDefinition } from '../contracts/kip-series-contract';

export type {
  IKipConcreteSeriesDefinition,
  IKipSeriesDefinition,
  IKipTemplateSeriesDefinition,
  THistoryMethod
} from '../contracts/kip-series-contract';

/**
 * Reconcile summary returned by the KIP plugin `/plugins/kip/series/reconcile` endpoint.
 */
export interface IKipSeriesReconcileResult {
  created: number;
  updated: number;
  deleted: number;
  total: number;
}

@Injectable({
  providedIn: 'root'
})
export class KipSeriesApiClientService {
  private readonly http = inject(HttpClient);
  private readonly connection = inject(SignalKConnectionService);
  private readonly pluginConfig = inject(PluginConfigClientService);

  /** KIP plugin API base, once the server is discovered; null before. */
  private get kipPluginServiceUrl(): string | null {
    return this.connection.serverServiceEndpoint$.getValue().httpServiceUrl ? `${this.connection.serverUrl}/plugins/kip/` : null;
  }

  /**
   * Reconciles the full KIP history series set with the backend plugin.
   *
   * @param {IKipSeriesDefinition[]} seriesDefinitions Desired full set of series definitions.
   * @returns {Promise<IKipSeriesReconcileResult | null>} Reconcile summary when successful, otherwise null.
   *
   * @example
  * const result = await kipSeriesApiClientService.reconcileSeries([
   *   {
   *     seriesId: 'widget-123:datachart',
   *     datasetUuid: 'widget-123',
   *     ownerWidgetUuid: 'widget-123',
   *     ownerWidgetSelector: 'widget-data-chart',
   *     path: 'navigation.speedThroughWater',
   *     source: 'default',
   *     timeScale: 'minute',
   *     period: 10,
   *     enabled: true
   *   }
   * ]);
   *
   * @memberof KipSeriesApiClientService
   */
  public async reconcileSeries(seriesDefinitions: IKipSeriesDefinition[]): Promise<IKipSeriesReconcileResult | null> {
    try {
      const modeConfig = await this.pluginConfig.getKipRuntimeModeConfigCached('kip');
      if (!modeConfig.historySeriesServiceEnabled) {
        console.warn('[KipSeriesApiClientService] Reconcile skipped because history-series service is disabled in KIP plugin settings');
        return null;
      }

      if (!this.kipPluginServiceUrl) {
        console.warn('[KipSeriesApiClientService] No KIP plugin endpoint available for series reconcile');
        return null;
      }

      const reconcileUrl = `${this.kipPluginServiceUrl}series/reconcile`;
      console.log(`[KipSeriesApiClientService] POST ${reconcileUrl} (${seriesDefinitions.length} series)`);

      const response = await firstValueFrom(
        this.http.post<IKipSeriesReconcileResult>(reconcileUrl, seriesDefinitions)
      );

      console.log(
        `[KipSeriesApiClientService] Series reconcile successful (created=${response.created}, updated=${response.updated}, deleted=${response.deleted}, total=${response.total})`
      );
      return response;
    } catch (error) {
      console.error('[KipSeriesApiClientService] Series reconcile request failed:', error);
      return null;
    }
  }

  /**
   * Fetches all effective history-series definitions currently known by the KIP plugin.
   *
   * @returns {Promise<IKipSeriesDefinition[] | null>} Series definitions when successful, otherwise null.
   *
   * @example
   * const rows = await kipSeriesApiClientService.getSeriesDefinitions();
   * if (rows) {
   *   console.log(rows.length);
   * }
   */
  public async getSeriesDefinitions(): Promise<IKipSeriesDefinition[] | null> {
    try {
      const modeConfig = await this.pluginConfig.getKipRuntimeModeConfigCached('kip');
      if (!modeConfig.historySeriesServiceEnabled) {
        console.warn('[KipSeriesApiClientService] Series list skipped because history-series service is disabled in KIP plugin settings');
        return null;
      }

      if (!this.kipPluginServiceUrl) {
        console.warn('[KipSeriesApiClientService] No KIP plugin endpoint available for series list');
        return null;
      }

      const listUrl = `${this.kipPluginServiceUrl}series`;
      return await firstValueFrom(this.http.get<IKipSeriesDefinition[]>(listUrl));
    } catch (error) {
      console.error('[KipSeriesApiClientService] Series list request failed:', error);
      return null;
    }
  }
}
