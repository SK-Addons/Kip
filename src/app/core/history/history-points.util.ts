import type { IHistoryValuesResponse } from './history-api-client.service';

/** A value read from the History API. Null: nothing was recorded then, which a chart draws as a gap. */
export interface IHistoryPoint {
  timestamp: number;
  value: number | null;
}

/**
 * The values of a History API response about one path.
 *
 * @param response The response to a request for one path and one aggregate (`navigation.speedOverGround:avg`).
 * @returns Its values in SI units, oldest first; empty when there is no response.
 * @example const points = historyPoints(await history.getValues({ paths: 'navigation.speedOverGround:avg', duration: 'PT1H' }));
 */
export function historyPoints(response: IHistoryValuesResponse | null): IHistoryPoint[] {
  return (response?.data ?? []).map(([time, value]) => ({
    timestamp: Date.parse(time as string),
    value: typeof value === 'number' && Number.isFinite(value) ? value : null
  }));
}
