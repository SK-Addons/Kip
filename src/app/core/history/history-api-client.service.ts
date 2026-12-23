import { inject, Service } from '@angular/core';
import { compare } from 'compare-versions';
import type { AggregateMethod, TimeRangeQueryParams } from '@signalk/server-api/history';
import type { ISkHttpResult } from '../interfaces/signalk-http.interfaces';
import { SignalKConnectionService } from '../signalk/signalk-connection.service';
import { ConfigService } from '../config/config.service';
import { SignalKV2ApiService } from '../signalk/signalk-v2-api.service';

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

/** Provider id the KIP plugin registers with the Signal K History API. */
export const KIP_HISTORY_PROVIDER_ID = 'kip';

/** First Signal K server version that reads `|sourceRef` in History `paths` (SignalK/signalk-server#2737). */
const HISTORY_SOURCE_REF_MIN_SERVER = '2.29.0';

/**
 * A path of the user's vessel as the History API names it, without `self.` or `vessels.self.`.
 *
 * @param path A path, with or without its prefix.
 * @returns The path without the prefix.
 * @example historyPath('self.navigation.speedOverGround') // 'navigation.speedOverGround'
 */
export function historyPath(path: string): string {
  return path.trim().replace(/^(vessels\.)?self\./, '');
}

/**
 * Adds a Signal K source to one History API path expression (`path[:method[:param]]|sourceRef`).
 *
 * KIP's source keys are Signal K `$source` values, which is what the History API takes as `sourceRef`.
 * KIP's `default` source (the value the server keeps after its source priorities) maps to no `sourceRef`.
 *
 * @param pathExpression A path with its optional aggregate and parameter, e.g. `navigation.speedOverGround:sma:5`.
 * @param source The widget's source: a `$source` key, `default`, or nothing.
 * @returns The expression, with `|source` for a specific source.
 * @example withHistorySource('navigation.speedOverGround:avg', 'can0.115') // 'navigation.speedOverGround:avg|can0.115'
 */
export function withHistorySource(pathExpression: string, source: string | null | undefined): string {
  const sourceRef = source?.trim();
  return sourceRef && sourceRef !== 'default' ? `${pathExpression}|${sourceRef}` : pathExpression;
}

/**
 * Client for the Signal K v2 History API (`/signalk/v2/api/history/...`).
 *
 * Calls go through `SignalKV2ApiService`, which logs failures with their reason.
 * A server without a History provider answers 501 (`unavailable`). Every read returns `null` on failure.
 *
 * Provider choice follows this display's History setting (`ConfigService.settings.historyProvider`):
 * - KIP: reads ask for the KIP plugin's provider (`provider=kip`), whatever the server default, when it is registered.
 * - Server default, or KIP not registered: reads leave `provider` out and the server's default provider answers.
 */
@Service({ autoProvided: false })
export class HistoryApiClientService {
  private readonly v2 = inject(SignalKV2ApiService);
  private readonly connection = inject(SignalKConnectionService);
  private readonly settings = inject(ConfigService).settings;
  private providersInFlight: Promise<string[] | null> | null = null;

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
    const query = { ...(await this.providerParam()), ...timeRangeParams(params) };
    return dataOrNull(await this.v2.get<string[]>('history/paths', { params: query }));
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
    const query = { ...(await this.providerParam()), ...timeRangeParams(params) };
    return dataOrNull(await this.v2.get<string[]>('history/contexts', { params: query }));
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
    const paths = this.serverReadsSourceRef() ? params.paths : withoutHistorySources(params.paths);
    const query: Record<string, string> = { ...(await this.providerParam()), paths, ...timeRangeParams(params) };
    if (params.context) {
      query['context'] = params.context;
    }
    if (params.resolution !== undefined && params.resolution !== null) {
      query['resolution'] = params.resolution.toString();
    }
    return dataOrNull(await this.v2.get<IHistoryValuesResponse>('history/values', { params: query }));
  }

  /**
   * Lists the History providers registered on the server (`GET history/_providers`).
   * Concurrent calls share one request.
   *
   * @returns The provider ids, or `null` when the list cannot be read.
   * @example
   *   const providers = await historyService.getProviders(); // ['kip', 'signalk-to-influxdb2']
   */
  public getProviders(): Promise<string[] | null> {
    this.providersInFlight ??= this.fetchProviders().finally(() => {
      this.providersInFlight = null;
    });
    return this.providersInFlight;
  }

  private async fetchProviders(): Promise<string[] | null> {
    const result = await this.v2.get<Record<string, unknown>>('history/_providers', { validate: isProviderMap });
    return result.ok ? Object.keys(result.data) : null;
  }

  /** Older servers read `|sourceRef` as part of the aggregate and fail the request, so they get the path without its source. */
  private serverReadsSourceRef(): boolean {
    const version = this.connection.serverVersion$.getValue();
    try {
      return !!version && compare(version, HISTORY_SOURCE_REF_MIN_SERVER, '>=');
    } catch {
      return false;
    }
  }

  /** `provider=kip` when this display reads from KIP and the KIP plugin is a registered provider, otherwise nothing (server default). */
  private async providerParam(): Promise<Record<string, string>> {
    if (this.settings.historyProvider() === 'default' || !this.v2.baseUrl()) {
      return {};
    }
    const providers = await this.getProviders();
    return providers?.includes(KIP_HISTORY_PROVIDER_ID) ? { provider: KIP_HISTORY_PROVIDER_ID } : {};
  }
}

/** `a:avg|src,b:max|src` → `a:avg,b:max`. */
function withoutHistorySources(paths: string): string {
  return paths.split(',').map(spec => spec.split('|')[0]).join(',');
}

function isProviderMap(body: unknown): body is Record<string, unknown> {
  return !!body && typeof body === 'object' && !Array.isArray(body);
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
