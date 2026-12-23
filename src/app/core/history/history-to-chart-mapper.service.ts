import { Injectable } from '@angular/core';
import { circularMean, circularMinMax, normalizeRadians, type TAngleDomain } from './angle-statistics.util';
import { IHistoryValuesResponse } from './history-api-client.service';

/**
 * Normalized historical datapoint shape used by chart-oriented consumers.
 */
export interface IHistoryChartDatapoint {
  timestamp: number;
  data: {
    value: number | null;
    sma?: number | null;
    ema?: number | null;
    doubleEma?: number | null;
    lastAverage?: number | null;
    lastMinimum?: number | null;
    lastMaximum?: number | null;
  };
}

/**
 * Shared adapter that converts Signal K History API responses into a normalized
 * chart-friendly datapoint layout.
 */
@Injectable({
  providedIn: 'root'
})
export class HistoryToChartMapperService {
  /**
   * Maps a History API response payload into normalized chart datapoints.
   *
   * - Detects aggregate columns (`avg`/`average`, `sma`, `min`, `max`) from
   *   `response.values`.
   * - Emits one datapoint per response row.
   * - Computes dataset-wide summary stats from mapped datapoint values and
   *   stores them on the final datapoint (`lastAverage`, `lastMinimum`, `lastMaximum`).
   *
   * @param {IHistoryValuesResponse} response Raw History API response.
   * @param {{ unit: string; domain: TAngleDomain }} options Mapping options.
   * @param {string} options.unit Base unit (e.g., `number`, `rad`) used to choose scalar vs circular math.
   * @param {TAngleDomain} options.domain Angular domain interpretation for `rad` values.
   * @returns {IHistoryChartDatapoint[]} Normalized datapoints ready for chart/data prefill pipelines.
   *
   * @example
   * const datapoints = adapter.mapValuesToChartDatapoints(response, {
   *   unit: 'number',
   *   domain: 'scalar'
   * });
   */
  public mapValuesToChartDatapoints(
    response: IHistoryValuesResponse,
    options: { unit: string; domain: TAngleDomain }
  ): IHistoryChartDatapoint[] {
    const rows = response?.data;
    if (!rows || rows.length === 0) {
      return [];
    }

    let smaIndex = -1;
    let avgIndex = -1;
    if (response.values && Array.isArray(response.values)) {
      for (let i = 0; i < response.values.length; i++) {
        const rawMethod = response.values[i]?.method;
        const method = typeof rawMethod === 'string' ? rawMethod.toLowerCase() : rawMethod;
        if (!method) continue;
        const index = i + 1; // +1 because index 0 is timestamp
        if (method === 'sma') smaIndex = index;
        else if (method === 'avg' || method === 'average') avgIndex = index;
      }

      if (avgIndex < 0 && response.values.length === 1) {
        avgIndex = 1;
      }
    } else if (rows[0]?.length > 1) {
      avgIndex = 1;
    }

    const shouldNormalizeAngle = options.unit === 'rad';

    const datapoints: IHistoryChartDatapoint[] = [];

    let scalarSum = 0;
    let scalarMin = Number.POSITIVE_INFINITY;
    let scalarMax = Number.NEGATIVE_INFINITY;
    let scalarCount = 0;

    const angleValues: number[] = [];

    for (const row of rows) {
      if (!Array.isArray(row) || row.length === 0) continue;

      const timestamp = Date.parse(row[0] as string);

      let smaValue = smaIndex >= 0 ? (row[smaIndex] as number | null) : null;
      let avgValue = avgIndex >= 0 ? (row[avgIndex] as number | null) : null;

      if (shouldNormalizeAngle) {
        smaValue = Number.isFinite(smaValue) ? normalizeRadians(smaValue as number, options.domain) : null;
        avgValue = Number.isFinite(avgValue) ? normalizeRadians(avgValue as number, options.domain) : null;
      } else {
        smaValue = Number.isFinite(smaValue) ? (smaValue as number) : null;
        avgValue = Number.isFinite(avgValue) ? (avgValue as number) : null;
      }

      if (Number.isFinite(avgValue)) {
        const value = avgValue as number;
        if (shouldNormalizeAngle) {
          angleValues.push(value);
        } else {
          scalarCount++;
          scalarSum += value;
          if (value < scalarMin) scalarMin = value;
          if (value > scalarMax) scalarMax = value;
        }
      }

      datapoints.push({
        timestamp,
        data: {
          value: avgValue,
          sma: smaValue,
          ema: null,
          doubleEma: null,
          lastAverage: null,
          lastMinimum: null,
          lastMaximum: null
        }
      });
    }

    if (datapoints.length > 0) {
      let datasetAverage: number | null = null;
      let datasetMinimum: number | null = null;
      let datasetMaximum: number | null = null;

      if (shouldNormalizeAngle && angleValues.length > 0) {
        const { min, max } = circularMinMax(angleValues);
        datasetAverage = normalizeRadians(circularMean(angleValues), options.domain);
        datasetMinimum = normalizeRadians(min, options.domain);
        datasetMaximum = normalizeRadians(max, options.domain);
      } else if (!shouldNormalizeAngle && scalarCount > 0) {
        datasetAverage = scalarSum / scalarCount;
        datasetMinimum = scalarMin;
        datasetMaximum = scalarMax;
      }

      if (datasetAverage !== null && datasetMinimum !== null && datasetMaximum !== null) {
        const finalDatapoint = datapoints[datapoints.length - 1];
        finalDatapoint.data.lastAverage = datasetAverage;
        finalDatapoint.data.lastMinimum = datasetMinimum;
        finalDatapoint.data.lastMaximum = datasetMaximum;
      }
    }

    return datapoints;
  }
}
