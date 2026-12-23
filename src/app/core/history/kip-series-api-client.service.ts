import { inject, signal, Service } from '@angular/core';
import { toSkHttpError } from '../signalk/signalk-http-request.util';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { SignalKConnectionService } from '../signalk/signalk-connection.service';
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

@Service({ autoProvided: false })
export class KipSeriesApiClientService {
  private readonly http = inject(HttpClient);
  private readonly connection = inject(SignalKConnectionService);
  private readonly _recordingOff = signal(false);
  /** The KIP plugin answered that it does not record history series (503): asking again changes nothing until reload. */
  public readonly recordingOff = this._recordingOff.asReadonly();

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
      const failure = toSkHttpError(error);
      // 503: the administrator turned off series recording in the KIP plugin (or node:sqlite is missing).
      if (failure.reason === 'unavailable') {
        this._recordingOff.set(true);
        console.warn('[KipSeriesApiClientService] The KIP plugin does not record history series:', failure.message);
      } else {
        console.error('[KipSeriesApiClientService] Series reconcile request failed:', error);
      }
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
