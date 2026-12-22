import { Injectable, effect, inject, OnDestroy, signal, untracked } from '@angular/core';
import { BehaviorSubject, Subscription, Observable, ReplaySubject, withLatestFrom, concat, skip, from, filter, merge, shareReplay, take, tap, timer } from 'rxjs';
import { DataService, IPathUpdate } from './data.service';
import { HistoryApiClientService, IHistoryValuesResponse, IHistoryValuesQueryParams, withHistorySource } from './history-api-client.service';
import { HistoryToChartMapperService } from './history-to-chart-mapper.service';
import { sameSpec, TDatasetSpec, WidgetDatasetOrchestratorService } from './widget-dataset-orchestrator.service';


export interface IDatasetServiceDatapoint {
  timestamp: number;
  data: {
    value: number;
    sma?: number; // Simple Moving Average
    ema?: number; // Exponential Moving Average - A better Moving Average calculation than Simple Moving Average
    doubleEma?: number; // Double Exponential Moving Average - Moving Average that is even more reactive to data variation then EMA. Suitable for wind and angle average calculations
    lastAngleAverage?: number;
    lastAverage?: number; // Computed from the latest historicalData.
    lastMinimum?: number;
    lastMaximum?: number;
  }
}

export type TimeScaleFormat = "day" | "hour" | "minute" | "second" | "Last Minute" | "Last 5 Minutes" | "Last 30 Minutes";

export interface IDatasetServiceDatasetConfig {
  uuid: string;
  path: string;
  pathSource: string;
  baseUnit: string;         // The path's Signal K base unit type
  timeScaleFormat: TimeScaleFormat;  // Dataset time scale measure.
  period: number;           // Window size expressed in units of timeScaleFormat (ignored for "Last *" presets).
  label: string;           // label of the historicalData
  editable?: boolean;       // Whether the dataset is editable, or created with Widgets and not editable by user
  sampleTime?: number;      // Time between two datapoints in milliseconds. By default, it follows from the window size.
};

export interface IDatasetServiceDataSourceInfo {
  sampleTime: number;       // DataSource Observer's path value sampling rate in milliseconds. ie. How often we get data from Signal K.
  maxDataPoints: number;    // How many data points do we keep for that timescale
  smoothingPeriod: number;  // Number of previous plus current value to use as the moving average
};

interface IDatasetServiceDataSource extends IDatasetServiceDataSourceInfo {
  uuid: string;
  path: string;
  pathSource: string;
  pathObserverSubscription: Subscription | null;
  historicalData: number[];
  /** The latest update of the dataset's source path (value, staleness), for its widget's stale indicator. */
  source$: BehaviorSubject<IPathUpdate | null>;
};
interface IDatasetServiceObserverRegistration {
  datasetUuid: string;
  rxjsSubject: ReplaySubject<IDatasetServiceDatapoint>;
}

// How to interpret angular (radian) data
type AngleDomain = 'scalar' | 'direction' | 'signed';

@Injectable({
  providedIn: 'root'
})
export class DatasetStreamService implements OnDestroy {
  private readonly data = inject(DataService);
  private readonly orchestrator = inject(WidgetDatasetOrchestratorService);
  private readonly history = inject(HistoryApiClientService);
  private readonly historyChartAdapter = inject(HistoryToChartMapperService);
  private readonly historyMinSampleTimeMs = 1000;

  private readonly _datasets = signal<ReadonlyMap<string, IDatasetServiceDatasetConfig>>(new Map());
  /** The datasets recording now, by UUID. A dataset started again (its configuration changed) is a new object. */
  public readonly datasets = this._datasets.asReadonly();
  private _svcDataSource: IDatasetServiceDataSource[] = [];
  private _svcSubjectObserverRegistry: IDatasetServiceObserverRegistration[] = [];
  /** Settles once the datasets started so far are seeded with their history. */
  private _started: Promise<void> = Promise.resolve();

  // List of Signal K paths that should be interpreted as signed angles (-π, π].
  // Add your specific paths here. All other radian paths will default to direction domain [0, 2π).
  private readonly signedAnglePaths = new Set<string>([
    "self.navigation.attitude.roll",
    "self.navigation.attitude.pitch",
    "self.navigation.attitude.yaw",
    "self.environment.wind.angleApparent",
    "self.environment.wind.angleTrueGround",
    "self.environment.wind.angleTrueWater",
    "self.steering.rudderAngle",
    "self.environment.wind.directionTrue.trend.shift"
  ]);

  constructor() {
    // The datasets follow the widgets: started, stopped or started again as the wanted list changes.
    effect(() => {
      const wanted = this.orchestrator.wanted();
      untracked(() => this.reconcile(wanted));
    });
  }

  /**
   * Makes the recording datasets those wanted: new ones start, missing ones stop, changed ones start again.
   * Unchanged ones keep running, with what they recorded.
   */
  private reconcile(wanted: readonly TDatasetSpec[]): void {
    const running = this._datasets();
    const wantedIds = new Set(wanted.map(spec => spec.uuid));
    let changed = false;
    for (const uuid of running.keys()) {
      if (!wantedIds.has(uuid)) {
        this.remove(uuid);
        changed = true;
      }
    }
    const next = new Map<string, IDatasetServiceDatasetConfig>();
    const starts: Promise<void>[] = [];
    for (const spec of wanted) {
      const current = running.get(spec.uuid);
      if (current && sameSpec(current, spec)) {
        next.set(spec.uuid, current);
        continue;
      }
      if (current) this.stop(spec.uuid);
      const configuration: IDatasetServiceDatasetConfig = { ...spec, baseUnit: this.data.getPathUnitType(spec.path) ?? '' };
      next.set(spec.uuid, configuration);
      // Its subject is registered at once: widgets observe it before its history arrives.
      starts.push(this.start(configuration));
      changed = true;
    }
    if (!changed) return;
    this._datasets.set(next);
    this._started = Promise.all([this._started, ...starts]).then(() => undefined);
  }

  /**
   * Registers the historicalData Subject. To enable historicalData subscribers to automatically receive all of the
   * historicalData's past recorded data, a ReplaySubject is used and configured to emit the latest
   * historicalData values.
   *
   * @private
   * @param {string} uuid
   * @memberof DatasetStreamService
   */
  private setupServiceSubjectRegistry(uuid: string, replayDatapoints: number): void {
    const entryIndex = this._svcSubjectObserverRegistry.findIndex(entry => entry.datasetUuid == uuid);

    if (entryIndex >= 0) {
      this._svcSubjectObserverRegistry[entryIndex].rxjsSubject.complete();
      this._svcSubjectObserverRegistry.splice(entryIndex, 1);
    }

    this._svcSubjectObserverRegistry.push({
      datasetUuid: uuid,
      rxjsSubject: new ReplaySubject(replayDatapoints)
    });
  }

  private createDataSourceConfiguration(dsConf: IDatasetServiceDatasetConfig): IDatasetServiceDataSource {
    const smoothingPeriodFactor = 0.25;
    const targetPointsPerWindow = 120;
    const minSampleTimeMs = 100;
    const windowMs = resolveWindowMs(dsConf.timeScaleFormat, dsConf.period);

    // Target a consistent datapoint density across time windows.
    // For very small windows, enforce a minimum sampling interval for performance.
    const derivedSampleTimeMs = windowMs > 0 ? Math.max(minSampleTimeMs, Math.round(windowMs / targetPointsPerWindow)) : 1000;
    const sampleTimeMs = dsConf.sampleTime ? Math.max(minSampleTimeMs, dsConf.sampleTime) : derivedSampleTimeMs;
    const maxDataPoints = Math.max(1, Math.ceil(windowMs / sampleTimeMs));
    const smoothingPeriod = Math.max(1, Math.floor(maxDataPoints * smoothingPeriodFactor));

    const newDataSourceConfiguration: IDatasetServiceDataSource = {
      uuid: dsConf.uuid,
      path: dsConf.path,
      pathSource: dsConf.pathSource,
      pathObserverSubscription: null,
      sampleTime: sampleTimeMs,
      maxDataPoints,
      smoothingPeriod,
      historicalData: [],
      source$: new BehaviorSubject<IPathUpdate | null>(null)
    }

    // Enforce minimum of 1 for maxDataPoints to prevent infinite size array
    if (!newDataSourceConfiguration.maxDataPoints || newDataSourceConfiguration.maxDataPoints < 1) {
      newDataSourceConfiguration.maxDataPoints = 1;
    }

    if (!newDataSourceConfiguration.sampleTime || newDataSourceConfiguration.sampleTime < 1) {
      newDataSourceConfiguration.sampleTime = 1;
    }

    return newDataSourceConfiguration;

    function resolveWindowMs(timeScaleFormat: TimeScaleFormat, period: number): number {
      switch (timeScaleFormat) {
        case 'Last Minute':
          return 60_000;
        case 'Last 5 Minutes':
          return 5 * 60_000;
        case 'Last 30 Minutes':
          return 30 * 60_000;
        case 'day':
          return Math.max(0, period) * 24 * 60 * 60_000;
        case 'hour':
          return Math.max(0, period) * 60 * 60_000;
        case 'minute':
          return Math.max(0, period) * 60_000;
        case 'second':
          return Math.max(0, period) * 1_000;
        default:
          return 0;
      }
    }
  }

  /**
   * Starts the datasets the widgets want now, and waits for their history.
   *
   * @returns Settles once they are seeded.
   * @example
   * await datasetStreamService.waitUntilReady();
   * // All datasets are now seeded and ready for subscribers
   */
  public waitUntilReady(): Promise<void> {
    this.reconcile(untracked(this.orchestrator.wanted));
    return this._started;
  }

  /**
   * Starts the recording process of a Data Source. It firsts reads the historicalData configuration,
   * then starts building the historicalData values, and pushes them to the Subject.
   *
   * This method handles the process that takes SK data and feeds the Subject. Clients/Observers,
   * (widgets mostly), will use the getDatasetObservable() method to receive data from the Subject.
   *
   * Concept: SK_path_values -> datasource -> (ReplaySubject) <- Widget observers
   *
   * Once a datasource is started, subscribers will receive historical data (from History API if available,
   * equal to the length of the dataset) pushed to the Subject, followed by live future data.
   *
   * @param configuration The dataset to start.
   * @returns Settles once its history is seeded.
   */
  private async start(configuration: IDatasetServiceDatasetConfig): Promise<void> {
    const newDataSourceConfig: IDatasetServiceDataSource = this.createDataSourceConfiguration(configuration);
    this.setupServiceSubjectRegistry(newDataSourceConfig.uuid, newDataSourceConfig.maxDataPoints);
    const dataSource = this._svcDataSource[this._svcDataSource.push(newDataSourceConfig) - 1];

    console.log(
      `[DatasetStreamService] Starting recording process: ${configuration.path}, Scale: ${configuration.timeScaleFormat}, Period: ${configuration.period}, Datapoints: ${newDataSourceConfig.maxDataPoints}`
    );

    if (configuration.baseUnit) return this.record(configuration, dataSource, configuration.baseUnit);
    // At startup the path's metadata is not there yet: it comes with the first value, once KIP is connected. The
    // history waits for it, since angles are averaged as angles only when the unit says so. Startup does not.
    // The path may already hold a value: then the wait ends inside `subscribe()`, before it returns.
    let waiting: Subscription | null = null;
    waiting = this.data.subscribePath(configuration.path, configuration.pathSource)
      .pipe(filter(update => update.data.value != null || !!update.meta), take(1))
      .subscribe(() => {
        if (dataSource.pathObserverSubscription === waiting) dataSource.pathObserverSubscription = null;
        this.data.unsubscribePath(configuration.path, configuration.pathSource);
        void this.record(configuration, dataSource, this.data.getPathUnitType(configuration.path) ?? '');
      });
    // Still waiting: a stop releases the path. Done already: `record()` may hold the path's subscription now.
    if (!waiting.closed) dataSource.pathObserverSubscription = waiting;
  }

  /** Seeds a started dataset with its history, then records the path's values. */
  private async record(configuration: IDatasetServiceDatasetConfig, dataSource: IDatasetServiceDataSource, unit: string): Promise<void> {
    // Decide how to interpret the dataset values (scalar vs radian domains)
    const angleDomain = this.resolveAngleDomain(configuration.path, unit);

    // Attempt to seed dataset with history if eligible
    const historyResolutionSeconds = Math.max(1, Math.round(dataSource.sampleTime / 1000));
    if (this.shouldSeedHistory(dataSource.sampleTime)) {
      await this.seedHistoryData(dataSource, configuration, historyResolutionSeconds, unit, angleDomain);
    }

    // A concurrent stop() may have removed this dataSource while history was loading -
    // don't resurrect a DataService registration for a dataset that's already stopped;
    // nothing would ever release it.
    if (!this._svcDataSource.includes(dataSource)) {
      return;
    }

    // Share the latest update so we can:
    // 1) emit immediately on the first value (chart isn't blank)
    // 2) then emit periodically using the latest value
    // A null (no reading) or stale update is kept as the latest so sampling stops, leaving a gap
    // rather than repeating the last good value. Sampling also stops while KIP has lost its data
    // stream: the last value received may no longer be true.
    const path$ = this.data.subscribePath(configuration.path, configuration.pathSource).pipe(
      tap((u: IPathUpdate) => dataSource.source$.next(u)),
      shareReplay({ bufferSize: 1, refCount: true })
    );

    const isCurrent = (u: IPathUpdate) => u.data.value != null && !u.staleness.stale && !this.data.dataStreamLost().lost;
    const firstValue$ = path$.pipe(filter(isCurrent), take(1));

    const sampled$ = timer(dataSource.sampleTime, dataSource.sampleTime).pipe(
      withLatestFrom(path$, (_tick, value) => value),
      filter(isCurrent)
    );

    // Subscribe to path data, update historicalData/stats and send new values to Observers
    dataSource.pathObserverSubscription = merge(firstValue$, sampled$).subscribe((newValue: IPathUpdate) => {
      // Keep the array to specified size before adding new value
      if (dataSource.maxDataPoints > 0 && dataSource.historicalData.length >= dataSource.maxDataPoints) {
        dataSource.historicalData.shift();
      }
      dataSource.historicalData.push(newValue.data.value);

      const datapoint: IDatasetServiceDatapoint = this.updateDataset(dataSource, unit, angleDomain);

      const registration = this._svcSubjectObserverRegistry
        .find(observerRegistration => observerRegistration.datasetUuid === dataSource.uuid);
      registration?.rxjsSubject.next(datapoint);
    });
  }

  /**
   * Seeds a dataset with historical data from the History API.
   *
   * @private
   * @param {IDatasetServiceDataSource} dataSource The data source to seed.
   * @param {IDatasetServiceDatasetConfig} configuration The dataset config.
   * @param {number} historyResolutionSeconds The resolution in seconds (minimum 1).
   * @param {string} unit The path's base unit.
   * @param {AngleDomain} angleDomain The angle domain interpretation.
   * @return {Promise<void>}
   */
  private async seedHistoryData(
    dataSource: IDatasetServiceDataSource,
    configuration: IDatasetServiceDatasetConfig,
    historyResolutionSeconds: number,
    unit: string,
    angleDomain: AngleDomain
  ): Promise<void> {
    try {
      // Build history request path with aggregations
      const historyPath = this.buildHistoryPathString(
        configuration.path,
        configuration.pathSource,
        dataSource.smoothingPeriod
      );

      // Compute time range based on dataset config
      const windowMs = (() => {
        switch (configuration.timeScaleFormat) {
          case 'Last Minute': return 60_000;
          case 'Last 5 Minutes': return 5 * 60_000;
          case 'Last 30 Minutes': return 30 * 60_000;
          case 'day': return Math.max(0, configuration.period) * 24 * 60 * 60_000;
          case 'hour': return Math.max(0, configuration.period) * 60 * 60_000;
          case 'minute': return Math.max(0, configuration.period) * 60_000;
          case 'second': return Math.max(0, configuration.period) * 1_000;
          default: return 0;
        }
      })();

      const now = new Date();
      const query: IHistoryValuesQueryParams = {
        paths: historyPath,
        from: new Date(now.getTime() - windowMs).toISOString(),
        resolution: historyResolutionSeconds
      };

      // Fetch history data
      const response = await this.history.getValues(query);

      if (!response || !response.data || response.data.length === 0) {
        console.log(`[DatasetStreamService] No history data available for ${configuration.path}`);
        return;
      }

      // Convert history response to datapoints
      const historyDatapoints = this.convertHistoryToDatapoints(response, unit, angleDomain);

      // Seed the ReplaySubject with history datapoints
      const subject = this._svcSubjectObserverRegistry.find(r => r.datasetUuid === dataSource.uuid)?.rxjsSubject;
      if (subject && historyDatapoints.length > 0) {
        const seededPoints: IDatasetServiceDatapoint[] = [];
        dataSource.historicalData = [];

        historyDatapoints.forEach(historyPoint => {
          const value = historyPoint.data.value;
          if (!Number.isFinite(value)) {
            return;
          }

          if (dataSource.maxDataPoints > 0 && dataSource.historicalData.length >= dataSource.maxDataPoints) {
            dataSource.historicalData.shift();
          }
          dataSource.historicalData.push(value);

          const computedPoint = this.updateDataset(dataSource, unit, angleDomain);
          computedPoint.timestamp = historyPoint.timestamp;
          seededPoints.push(computedPoint);
        });

        seededPoints.forEach(dp => subject.next(dp));
        console.log(`[DatasetStreamService] Seeded ${seededPoints.length} history datapoints for ${configuration.path}`);
      }
    } catch (error) {
      console.warn(`[DatasetStreamService] Failed to seed history data for ${configuration.path}:`, error);
      // Continue with live-only mode; don't block dataset startup
    }
  }

  /**
   * Stops the recording process of a DataSource (unsubscribes from the Subject). This will stop
   * the processing of SK path data into the historicalData. Stop will not complete the Subject so that
   * if the process is restarted, observers (widgets) will automatically start to receive data.
   *
   * @private
   * @param {string} uuid The UUID of the DataSource to stop
   * @memberof DatasetStreamService
   */
  private stop(uuid: string) {
    const dsIndex = this._svcDataSource.findIndex(d => d.uuid == uuid);
    if (dsIndex === -1) {
      return;
    }
    console.log(`[DatasetStreamService] Stopping Dataset ${uuid} data capture`);
    const dataSource = this._svcDataSource[dsIndex];
    // pathObserverSubscription is only set once start() has actually reached its
    // subscribePath() call (it may still be awaiting a history seed) - only release
    // a registration this dataSource actually acquired.
    if (dataSource.pathObserverSubscription) {
      dataSource.pathObserverSubscription.unsubscribe();
      this.data.unsubscribePath(dataSource.path, dataSource.pathSource);
    }
    dataSource.source$.complete();
    this._svcDataSource.splice(dsIndex, 1);
  }

  /**
   * The configuration of a dataset recording now.
   *
   * @param uuid The dataset's UUID.
   * @returns Its configuration, or undefined when it does not record (yet).
   * @example const chart = datasets.getDatasetConfig(widgetUuid);
   */
  public getDatasetConfig(uuid: string): IDatasetServiceDatasetConfig | undefined {
    return this._datasets().get(uuid);
  }

  /**
   * Returns information on the Data Source configuration.
   *
   * @param {string} uuid The UUID of the desired Data Source
   * @return {*}  {IDatasetServiceDatasetConfig} A data Source configuration object
   * @memberof DatasetStreamService
   */
  public getDataSourceInfo(uuid: string): IDatasetServiceDataSourceInfo | undefined {
    return this._svcDataSource.find(config => config.uuid === uuid);
  }

  /** Stops a dataset and ends its observers' stream. */
  private remove(uuid: string): void {
    this.stop(uuid);
    console.log(`[DatasetStreamService] Removing Dataset: ${uuid}`);
    const registrationIndex = this._svcSubjectObserverRegistry.findIndex(r => r.datasetUuid === uuid);
    if (registrationIndex >= 0) {
      this._svcSubjectObserverRegistry[registrationIndex].rxjsSubject.complete();
      this._svcSubjectObserverRegistry.splice(registrationIndex, 1);
    }
  }

  /**
   * The datapoints of a dataset: those it holds, then each new one. Completes when the dataset stops.
   *
   * @param dataSetUuid The UUID of the dataset.
   * @returns The stream, or null when the dataset does not record.
   */
  public getDatasetObservable(dataSetUuid: string): Observable<IDatasetServiceDatapoint> | null {
    const registration = this._svcSubjectObserverRegistry.find(registration => registration.datasetUuid == dataSetUuid);

    if (registration) {
      return registration.rxjsSubject.asObservable();
    }

    return null;
  }

  /**
   * The updates of a dataset's source path (value and staleness), from its latest one. Lets the
   * widget that shows the dataset report its data as stale. Completes when the dataset stops.
   *
   * @param {string} dataSetUuid The UUID of the dataset.
   * @returns {Observable<IPathUpdate> | null} The source updates, or null for an unknown dataset.
   */
  public getDatasetSourceObservable(dataSetUuid: string): Observable<IPathUpdate> | null {
    const dataSource = this._svcDataSource.find(ds => ds.uuid === dataSetUuid);
    return dataSource
      ? dataSource.source$.pipe(filter((u): u is IPathUpdate => u !== null))
      : null;
  }

  /**
   * Returns an observable that emits a batch of the last N datapoints as an array,
   * then continues emitting live datapoints one by one.
   *
   * @param {string} dataSetUuid The UUID of the dataset
   * @param {number} batchSize The number of datapoints to batch for new subscribers
   * @returns {Observable<IDatasetServiceDatapoint[] | IDatasetServiceDatapoint>}
   */
  public getDatasetBatchThenLiveObservable(dataSetUuid: string): Observable<IDatasetServiceDatapoint[] | IDatasetServiceDatapoint> | null {
    const registration = this._svcSubjectObserverRegistry.find(
      registration => registration.datasetUuid == dataSetUuid
    );
    if (!registration) return null;

    const subject = registration.rxjsSubject;

    // Access the current buffer (not public API, but widely used)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const buffer = (subject as any)._buffer ? (subject as any)._buffer.slice() : [];

    // 1. Emit the batch (all buffered items) immediately
    const batch$ = from([buffer]);

    // 2. Live: skip the buffered items and emit new ones as they arrive
    const live$ = subject.pipe(skip(buffer.length));

    // 3. Concatenate: batch first, then live
    return concat(batch$, live$);
  }

  /**
   * Returns a new historicalData object created from the provided value. The returned
   * object will contain all information: timestamp, value, simple moving average
   * and statistics, etc.
   *
   * The returned object can later be push into a data source's historicalData array and made
   * part of the historicalData.
   *
   * @private
   * @param {number} smoothingPeriod The amount of previous historicalData rows used to calculate the doubleEma (Simple Moving Average). The doubleEma is the average of (current + (smoothingPeriod - 1)) value the average of the value and x number of previous values
   * @param {IDatasetServiceDatapoint[]} ds The historicalData object to update
   * @param {number} value The value to add to the historicalData
   * @return {*}  {IDatasetServiceDatapoint} A new historicalData object. Note: push() the object to the historicalData to
   * @memberof DatasetStreamService
   */
  private updateDataset(ds: IDatasetServiceDataSource, unit: string, domain: AngleDomain = 'scalar'): IDatasetServiceDatapoint {
    let avgCalc: number | undefined;
    let smaCalc: number | undefined;
    let minCalc: number | undefined;
    let maxCalc: number | undefined;

    if (unit === "rad") {
      // Circular statistics for angles
      avgCalc = this.circularMeanRad(ds.historicalData);
      const window = ds.historicalData.slice(-ds.smoothingPeriod);
      smaCalc = this.circularMeanRad(window);
      const { min, max } = this.circularMinMaxRad(ds.historicalData);

      // Normalize outputs to requested domain
      if (domain === 'direction') {
        avgCalc = this.normalizeToDirection(avgCalc);
        smaCalc = this.normalizeToDirection(smaCalc);
        minCalc = this.normalizeToDirection(min);
        maxCalc = this.normalizeToDirection(max);
      } else if (domain === 'signed') {
        avgCalc = this.normalizeToSigned(avgCalc);
        smaCalc = this.normalizeToSigned(smaCalc);
        minCalc = this.normalizeToSigned(min);
        maxCalc = this.normalizeToSigned(max);
      } else {
        // Fallback: treat as scalar (shouldn't happen for unit==='rad')
        minCalc = min;
        maxCalc = max;
      }
    } else {
      // Arithmetic statistics for scalars
      avgCalc = calculateAverage(ds.historicalData);
      smaCalc = calculateSMA(ds.historicalData, ds.smoothingPeriod);
      minCalc = Math.min(...ds.historicalData);
      maxCalc = Math.max(...ds.historicalData);
    }

    const newDatapoint: IDatasetServiceDatapoint = {
      timestamp: Date.now(),
      data: {
        value: unit === 'rad'
          ? (domain === 'signed'
            ? this.normalizeToSigned(ds.historicalData[ds.historicalData.length - 1])
            : this.normalizeToDirection(ds.historicalData[ds.historicalData.length - 1]))
          : ds.historicalData[ds.historicalData.length - 1],
        sma: smaCalc,
        lastAverage: avgCalc,
        lastMinimum: minCalc,
        lastMaximum: maxCalc
      }
    };

    return newDatapoint;

    function calculateAverage(arr: number[]): number | undefined {
      if (arr.length === 0) return undefined;
      const sum = arr.reduce((acc, val) => acc + val, 0);
      return sum / arr.length;
    }

    function calculateSMA(values: number[], windowSize: number): number {
      if (values.length < windowSize) windowSize = values.length;
      let sum = 0;
      for (let i = values.length - windowSize; i < values.length; i++) {
        sum += values[i];
      }
      return sum / windowSize;
    }
  }

  // Windowed circular mean (for SMA)
  private circularMeanRad(anglesRad: number[]): number {
    if (anglesRad.length === 0) return 0;
    const sumSin = anglesRad.reduce((sum, a) => sum + Math.sin(a), 0);
    const sumCos = anglesRad.reduce((sum, a) => sum + Math.cos(a), 0);
    return Math.atan2(sumSin / anglesRad.length, sumCos / anglesRad.length);
  }

  // Circular min/max: returns the smallest arc containing all points
  private circularMinMaxRad(anglesRad: number[]): { min: number, max: number } {
    if (anglesRad.length === 0) return { min: 0, max: 0 };
    const degAngles = anglesRad.map(a => ((a * 180 / Math.PI) + 360) % 360).sort((a, b) => a - b);
    let maxGap = 0;
    let minIdx = 0;
    for (let i = 0; i < degAngles.length; i++) {
      const next = (i + 1) % degAngles.length;
      const gap = (degAngles[next] - degAngles[i] + 360) % 360;
      if (gap > maxGap) {
        maxGap = gap;
        minIdx = next;
      }
    }
    // Convert back to radians
    const min = degAngles[minIdx] * Math.PI / 180;
    const max = degAngles[(minIdx - 1 + degAngles.length) % degAngles.length] * Math.PI / 180;
    return { min, max };
  }

  // Domain resolution helpers
  private resolveAngleDomain(path: string, unit: string): AngleDomain {
    if (unit !== 'rad') return 'scalar';
    const incoming = this.normalizePathKey(path);
    for (const candidate of this.signedAnglePaths) {
      if (incoming === this.normalizePathKey(candidate)) {
        return 'signed';
      }
    }
    return 'direction';
  }

  // Angle normalization helpers
  private normalizePathKey(path: string): string {
    return path.replace(/^vessels\.self\./, '').replace(/^self\./, '');
  }
  private mod(a: number, n: number): number { return ((a % n) + n) % n; }
  private normalizeToDirection(rad: number): number {
    const twoPi = 2 * Math.PI;
    return this.mod(rad, twoPi); // [0, 2π)
  }
  private normalizeToSigned(rad: number): number {
    const twoPi = 2 * Math.PI;
    return this.mod(rad + Math.PI, twoPi) - Math.PI; // (-π, π]
  }

  /**
   * Determines if history seeding is eligible for a dataset based on derived sampleTime.
  * History seeding is skipped when sampleTime is below the minimum supported threshold.
   *
   * @private
   * @param {number} sampleTime The derived sample time in milliseconds.
   * @returns {boolean} True if history seeding should be attempted, false otherwise.
   */
  private shouldSeedHistory(sampleTime: number): boolean {
    return sampleTime >= this.historyMinSampleTimeMs;
  }

  /**
   * Builds a History API request path string with aggregation suffixes.
   *
   * @private
   * @param {string} path The Signal K path (e.g., 'navigation.speedThroughWater')
   * @param {string} source The dataset's source; a specific source is sent as `|sourceRef` on each aggregation
   * @param {number} smoothingPeriod The smoothing period for SMA calculation
   * @returns {string} The formatted path string with aggregations (e.g., 'navigation.speedThroughWater:sma:5,navigation.speedThroughWater:avg,navigation.speedThroughWater:min,navigation.speedThroughWater:max')
   */
  private buildHistoryPathString(path: string, source: string, smoothingPeriod: number): string {
    // Normalize path: remove 'self.' or 'vessels.self.' prefix for History API
    const normalizedPath = path.replace(/^(vessels\.)?self\./, '');

    // Request aggregations: sma, avg, min, max
    const aggregations = [
      `${normalizedPath}:sma:${smoothingPeriod}`,
      `${normalizedPath}:avg`,
      `${normalizedPath}:min`,
      `${normalizedPath}:max`
    ];

    return aggregations.map(spec => withHistorySource(spec, source)).join(',');
  }

  /**
   * Converts History API response data into IDatasetServiceDatapoint items.
   *
   * @private
   * @param {IHistoryValuesResponse} response The History API response.
   * @param {string} unit The base unit type (for angle interpretation).
   * @param {AngleDomain} domain The angle domain (scalar, direction, or signed).
   * @returns {IDatasetServiceDatapoint[]} Array of datapoints with preserved timestamps.
   */
  private convertHistoryToDatapoints(
    response: IHistoryValuesResponse,
    unit: string,
    domain: AngleDomain
  ): IDatasetServiceDatapoint[] {
    return this.historyChartAdapter.mapValuesToChartDatapoints(response, {
      unit,
      domain
    }) as IDatasetServiceDatapoint[];
  }

  /**
   * On app/service teardown, stop all active data sources to release subscriptions.
   * We purposefully do not persist changes; this is runtime-only cleanup.
   */
  ngOnDestroy(): void {
    // Copy array as stop() mutates _svcDataSource
    [...this._svcDataSource].forEach(ds => {
      try { this.stop(ds.uuid); } catch { /* ignore */ }
    });
    // Complete and clear subjects/registrations without altering persisted configs
    this._svcSubjectObserverRegistry.forEach(reg => reg.rxjsSubject.complete());
    this._svcSubjectObserverRegistry = [];
  }
}
