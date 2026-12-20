import { Injectable, inject } from '@angular/core';
import type { AggregateMethod, TimeRangeQueryParams } from '@signalk/server-api/history';
import type { ISkHttpResult } from '../interfaces/signalk-http.interfaces';
import { SignalKV2ApiService } from './signalk-v2-api.service';

/**
 * Represents a single series metadata from the History API response.
 */
interface IHistoryValueMetadata {
  path: string;
  method?: AggregateMethod | 'avg'; // keep 'avg' for compatibility with existing backends/tests
}

/**
 * Complete response from the History API /values endpoint.
 */
export interface IHistoryValuesResponse {
  context: string;
  range: {
    from: string;
    to: string;
  };
  values: IHistoryValueMetadata[];
  data: (string | number | null | number[])[][];
}

/**
 * Query parameters supported by the /history/values endpoint in this app.
 *
 * Extends server-api query params while preserving current app compatibility:
 * - allows string `resolution` passthrough (e.g. `PT1S`)
 * - requires `paths` for the HTTP endpoint variant used by KIP
 */
export type IHistoryValuesQueryParams = Partial<TimeRangeQueryParams> & {
  paths: string;
  context?: string;
  resolution?: number | string;
};

/**
 * Query parameters supported by history endpoints that only require a time range.
 */
type IHistoryTimeRangeQueryParams = Partial<TimeRangeQueryParams>;

/**
 * Client for the Signal K v2 History API (`/signalk/v2/api/history/...`).
 *
 * Calls go through `SignalKV2ApiService`, which logs failures with their reason.
 * A server without a History provider answers 501 (`unavailable`). Every read returns `null` on failure.
 */
@Injectable({
  providedIn: 'root'
})
export class HistoryApiClientService {
  private readonly v2 = inject(SignalKV2ApiService);

  /**
   * Gets paths that have historical data available for the specified time range.
   *
   * @param {IHistoryTimeRangeQueryParams} params - Optional time range parameters.
   *   - from: Start of the time range (ISO 8601), optional
   *   - to: End of the time range (ISO 8601), optional
   *   - duration: Duration of the time range (ISO 8601 or milliseconds), optional
   *
   * @returns {Promise<string[] | null>} Array of Signal K paths with historical data, or null if the request fails.
   *
   * @example
   *   const paths = await historyService.getPaths({
   *     from: new Date(Date.now() - 3600000).toISOString(),
   *     to: new Date().toISOString()
   *   });
   *   if (paths) {
   *     console.log('Available paths:', paths);
   *   }
   *
   * @memberof HistoryApiClientService
   */
  public async getPaths(params?: IHistoryTimeRangeQueryParams): Promise<string[] | null> {
    return dataOrNull(await this.v2.get<string[]>('history/paths', { params: timeRangeParams(params) }));
  }

  /**
   * Gets contexts that have historical data available for the specified time range.
   *
   * @param {IHistoryTimeRangeQueryParams} params - Optional time range parameters.
   *   - from: Start of the time range (ISO 8601), optional
   *   - to: End of the time range (ISO 8601), optional
   *   - duration: Duration of the time range (ISO 8601 or milliseconds), optional
   *
   * @returns {Promise<string[] | null>} Array of Signal K contexts with historical data, or null if the request fails.
   *
   * @example
   *   const contexts = await historyService.getContexts({ duration: 'PT1H' });
   *   if (contexts) {
   *     console.log('Available contexts:', contexts);
   *   }
   *
   * @memberof HistoryApiClientService
   */
  public async getContexts(params?: IHistoryTimeRangeQueryParams): Promise<string[] | null> {
    return dataOrNull(await this.v2.get<string[]>('history/contexts', { params: timeRangeParams(params) }));
  }

  /**
   * Fetches historical data from the Signal K History API.
   *
   * History data comes from a History provider plugin on the Signal K server
   * (KIP, signalk-to-influxdb2, signalk-parquet…). Without a provider the server
   * answers 501 and this method returns null, as for any other failure.
   *
   * @param {IHistoryValuesQueryParams} params - Query parameters for the history request.
   *   - paths (required): comma-separated Signal K paths with optional aggregation suffixes
   *     (e.g., 'navigation.speedOverGround:sma:5,navigation.speedThroughWater:avg')
   *   - from, to, duration: define the time range
   *   - resolution: optional downsampling window
   *   - context: optional Signal K context (defaults to 'vessels.self')
   *
   * @returns {Promise<IHistoryValuesResponse | null>} The history response, or null if the request fails.
   *
   * @example
   *   const response = await historyService.getValues({
   *     paths: 'navigation.speedThroughWater:avg,navigation.speedThroughWater:min',
   *     from: new Date(Date.now() - 3600000).toISOString(),
   *     to: new Date().toISOString(),
   *     resolution: 1
   *   });
   *   if (response) {
   *     for (const [timestamp, ...values] of response.data) {
   *       console.log(timestamp, values);
   *     }
   *   }
   *
   * @memberof HistoryApiClientService
   */
  public async getValues(params: IHistoryValuesQueryParams): Promise<IHistoryValuesResponse | null> {
    const query: Record<string, string> = { paths: params.paths, ...timeRangeParams(params) };
    if (params.context) {
      query['context'] = params.context;
    }
    if (params.resolution !== undefined && params.resolution !== null) {
      query['resolution'] = params.resolution.toString();
    }
    return dataOrNull(await this.v2.get<IHistoryValuesResponse>('history/values', { params: query }));
  }

  public async getProviders(): Promise<string[]> {
    //TODO: implement real provider fetching when backend API support is available
    const result = await this.v2.get<unknown>('history/_providers');
    if (!result.ok) {
      throw new Error(result.error.message);
    }

    return ['kip'];
  }
}

function timeRangeParams(params?: IHistoryTimeRangeQueryParams): Record<string, string> {
  const query: Record<string, string> = {};
  if (params?.from) {
    query['from'] = params.from;
  }
  if (params?.to) {
    query['to'] = params.to;
  }
  if (params?.duration) {
    query['duration'] = params.duration.toString();
  }
  return query;
}

function dataOrNull<T>(result: ISkHttpResult<T>): T | null {
  return result.ok ? result.data : null;
}
