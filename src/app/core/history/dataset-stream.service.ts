import { effect, inject, OnDestroy, signal, untracked, Service } from '@angular/core';
import { BehaviorSubject, Observable, Subject, Subscription, concat, defer, filter, merge, of, shareReplay, take, tap, timer, withLatestFrom } from 'rxjs';
import { historyPath } from '../contracts/kip-series-contract';
import { DataService, IPathUpdate } from '../data/data.service';
import { circularMean, circularMinMax, normalizeRadians, type TAngleDomain } from './angle-statistics.util';
import { HistoryApiClientService, withHistorySource } from './history-api-client.service';
import { historyPoints } from './history-points.util';
import { timeScaleMs, type TimeScaleFormat } from './time-scale.util';
import { sameSpec, TDatasetSpec, WidgetDatasetOrchestratorService } from './widget-dataset-orchestrator.service';

export interface IDatasetServiceDatapoint {
  timestamp: number;
  data: {
    value: number;
    sma?: number; // Simple Moving Average
    lastAverage?: number; // Computed from the latest historicalData.
    lastMinimum?: number;
    lastMaximum?: number;
  }
}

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
  smoothingPeriod?: number; // Datapoints in the moving average. By default, a quarter of the window.
};

export interface IDatasetServiceDataSourceInfo {
  sampleTime: number;       // DataSource Observer's path value sampling rate in milliseconds. ie. How often we get data from Signal K.
  maxDataPoints: number;    // How many data points do we keep for that timescale
  smoothingPeriod: number;  // Number of previous plus current value to use as the moving average
};

/** Seeding needs one second between two datapoints: the finest resolution of the History API. */
const HISTORY_MIN_SAMPLE_TIME_MS = 1000;

/** A dataset recording now. */
interface IRecording {
  readonly configuration: IDatasetServiceDatasetConfig;
  readonly info: IDatasetServiceDataSourceInfo;
  /** The values of the window, as received, for its statistics. */
  readonly values: number[];
  /** The datapoints of the window, for those who start to observe the dataset. */
  readonly points: IDatasetServiceDatapoint[];
  readonly live$: Subject<IDatasetServiceDatapoint>;
  /** The latest update of the dataset's source path (value, staleness), for its widget's stale indicator. */
  readonly source$: BehaviorSubject<IPathUpdate | null>;
  /** Holds the path in `DataService`; null while the history is read. */
  subscription: Subscription | null;
}

@Service({ autoProvided: false })
export class DatasetStreamService implements OnDestroy {
  private readonly data = inject(DataService);
  private readonly orchestrator = inject(WidgetDatasetOrchestratorService);
  private readonly history = inject(HistoryApiClientService);

  private readonly _datasets = signal<ReadonlyMap<string, IDatasetServiceDatasetConfig>>(new Map());
  /** The datasets recording now, by UUID. A dataset started again (its configuration changed) is a new object. */
  public readonly datasets = this._datasets.asReadonly();
  private readonly recordings = new Map<string, IRecording>();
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
        this.stop(uuid);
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
      // It is there at once: widgets observe it before its history arrives.
      starts.push(this.start(configuration));
      changed = true;
    }
    if (!changed) return;
    this._datasets.set(next);
    this._started = Promise.all([this._started, ...starts]).then(() => undefined);
  }

  /** How a dataset samples its window. */
  private samplingOf(dsConf: IDatasetServiceDatasetConfig): IDatasetServiceDataSourceInfo {
    const smoothingPeriodFactor = 0.25;
    const targetPointsPerWindow = 120;
    const minSampleTimeMs = 100;
    const windowMs = timeScaleMs(dsConf.timeScaleFormat, dsConf.period);

    // Target a consistent datapoint density across time windows.
    // For very small windows, enforce a minimum sampling interval for performance.
    const derivedSampleTimeMs = windowMs > 0 ? Math.max(minSampleTimeMs, Math.round(windowMs / targetPointsPerWindow)) : 1000;
    const sampleTimeMs = dsConf.sampleTime ? Math.max(minSampleTimeMs, dsConf.sampleTime) : derivedSampleTimeMs;
    const maxDataPoints = Math.max(1, Math.ceil(windowMs / sampleTimeMs));
    const smoothingPeriod = Math.max(1, dsConf.smoothingPeriod ?? Math.floor(maxDataPoints * smoothingPeriodFactor));

    return { sampleTime: sampleTimeMs, maxDataPoints, smoothingPeriod };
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
   * Starts a dataset: seeds it with the history of its window, if the History API has it, then records the path.
   *
   * @param configuration The dataset to start.
   * @returns Settles once its history is seeded.
   */
  private async start(configuration: IDatasetServiceDatasetConfig): Promise<void> {
    const recording: IRecording = {
      configuration,
      info: this.samplingOf(configuration),
      values: [],
      points: [],
      live$: new Subject(),
      source$: new BehaviorSubject<IPathUpdate | null>(null),
      subscription: null
    };
    this.recordings.set(configuration.uuid, recording);

    console.log(
      `[DatasetStreamService] Starting recording process: ${configuration.path}, Scale: ${configuration.timeScaleFormat}, Period: ${configuration.period}, Datapoints: ${recording.info.maxDataPoints}`
    );

    if (configuration.baseUnit) return this.record(recording, configuration.baseUnit);
    // At startup the path's metadata is not there yet: it comes with the first value, once KIP is connected. The
    // history waits for it, since angles are averaged as angles only when the unit says so. Startup does not.
    // The path may already hold a value: then the wait ends inside `subscribe()`, before it returns.
    let waiting: Subscription | null = null;
    waiting = this.data.subscribePath(configuration.path, configuration.pathSource)
      .pipe(filter(update => update.data.value != null || !!update.meta), take(1))
      .subscribe(() => {
        if (recording.subscription === waiting) recording.subscription = null;
        this.data.unsubscribePath(configuration.path, configuration.pathSource);
        void this.record(recording, this.data.getPathUnitType(configuration.path) ?? '');
      });
    // Still waiting: a stop releases the path. Done already: `record()` may hold the path's subscription now.
    if (!waiting.closed) recording.subscription = waiting;
  }

  /** Seeds a started dataset with its history, then records the path's values. */
  private async record(recording: IRecording, unit: string): Promise<void> {
    const { configuration, info } = recording;
    const angleDomain = this.resolveAngleDomain(configuration.path, unit);

    if (info.sampleTime >= HISTORY_MIN_SAMPLE_TIME_MS) {
      await this.seedHistory(recording, unit, angleDomain);
    }

    // Stopped (or started again) while its history was read: subscribing now would hold the path for ever.
    if (this.recordings.get(configuration.uuid) !== recording) {
      return;
    }

    // Share the latest update so we can:
    // 1) emit immediately on the first value (chart isn't blank)
    // 2) then emit periodically using the latest value
    // A null (no reading) or stale update is kept as the latest so sampling stops, leaving a gap
    // rather than repeating the last good value. Sampling also stops while KIP has lost its data
    // stream: the last value received may no longer be true.
    const path$ = this.data.subscribePath(configuration.path, configuration.pathSource).pipe(
      tap((u: IPathUpdate) => recording.source$.next(u)),
      shareReplay({ bufferSize: 1, refCount: true })
    );

    const isCurrent = (u: IPathUpdate) => u.data.value != null && !u.staleness.stale && !this.data.dataStreamLost().lost;
    const firstValue$ = path$.pipe(filter(isCurrent), take(1));

    const sampled$ = timer(info.sampleTime, info.sampleTime).pipe(
      withLatestFrom(path$, (_tick, value) => value),
      filter(isCurrent)
    );

    recording.subscription = merge(firstValue$, sampled$).subscribe(update =>
      this.addValue(recording, update.data.value, Date.now(), unit, angleDomain)
    );
  }

  /** Fills a dataset with the history of its window. Without history, it goes on with the live values only. */
  private async seedHistory(recording: IRecording, unit: string, angleDomain: TAngleDomain): Promise<void> {
    const { configuration, info } = recording;
    try {
      const points = historyPoints(await this.history.getValues({
        // The other statistics of a datapoint come from these averages, as for live values.
        paths: withHistorySource(`${historyPath(configuration.path)}:avg`, configuration.pathSource),
        from: new Date(Date.now() - timeScaleMs(configuration.timeScaleFormat, configuration.period)).toISOString(),
        resolution: Math.round(info.sampleTime / 1000)
      }));
      for (const { timestamp, value } of points) {
        if (value !== null) this.addValue(recording, value, timestamp, unit, angleDomain);
      }
      console.log(`[DatasetStreamService] Seeded ${recording.points.length} history datapoints for ${configuration.path}`);
    } catch (error) {
      console.warn(`[DatasetStreamService] Failed to seed history data for ${configuration.path}:`, error);
    }
  }

  /** Adds a value to a dataset, in place of its oldest one when the window is full. */
  private addValue(recording: IRecording, value: number, timestamp: number, unit: string, domain: TAngleDomain): void {
    const { values, points, info } = recording;
    if (values.length >= info.maxDataPoints) {
      values.shift();
      points.shift();
    }
    values.push(value);
    const point = { timestamp, data: this.statisticsOf(values, info.smoothingPeriod, unit, domain) };
    points.push(point);
    recording.live$.next(point);
  }

  /** Stops a dataset: releases its path and ends its observers' streams. */
  private stop(uuid: string): void {
    const recording = this.recordings.get(uuid);
    if (!recording) return;
    console.log(`[DatasetStreamService] Stopping Dataset ${uuid} data capture`);
    this.recordings.delete(uuid);
    // Null while its history is read: the path is not held yet.
    if (recording.subscription) {
      recording.subscription.unsubscribe();
      this.data.unsubscribePath(recording.configuration.path, recording.configuration.pathSource);
    }
    recording.source$.complete();
    recording.live$.complete();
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
   * How a dataset samples its window.
   *
   * @param uuid The dataset's UUID.
   * @returns Its sampling, or undefined when it does not record.
   * @example const maxPoints = datasets.getDataSourceInfo(widgetUuid)?.maxDataPoints;
   */
  public getDataSourceInfo(uuid: string): IDatasetServiceDataSourceInfo | undefined {
    return this.recordings.get(uuid)?.info;
  }

  /**
   * The updates of a dataset's source path (value and staleness), from its latest one. Lets the
   * widget that shows the dataset report its data as stale. Completes when the dataset stops.
   *
   * @param uuid The dataset's UUID.
   * @returns The source updates, or null when the dataset does not record.
   */
  public getDatasetSourceObservable(uuid: string): Observable<IPathUpdate> | null {
    return this.recordings.get(uuid)?.source$.pipe(filter((u): u is IPathUpdate => u !== null)) ?? null;
  }

  /**
   * The datapoints of a dataset: those it holds, as one array, then each new one. Completes when the dataset stops.
   *
   * @param uuid The dataset's UUID.
   * @returns The stream, or null when the dataset does not record.
   */
  public getDatasetBatchThenLiveObservable(uuid: string): Observable<IDatasetServiceDatapoint[] | IDatasetServiceDatapoint> | null {
    const recording = this.recordings.get(uuid);
    return recording ? defer(() => concat(of([...recording.points]), recording.live$)) : null;
  }

  /** The latest value of a window, with the statistics of the window; angles go through circular ones. */
  private statisticsOf(values: readonly number[], smoothingPeriod: number, unit: string, domain: TAngleDomain): IDatasetServiceDatapoint['data'] {
    const value = values[values.length - 1];
    const smoothed = values.slice(-smoothingPeriod);
    if (unit === 'rad') {
      const { min, max } = circularMinMax([...values]);
      return {
        value: normalizeRadians(value, domain),
        sma: normalizeRadians(circularMean(smoothed), domain),
        lastAverage: normalizeRadians(circularMean([...values]), domain),
        lastMinimum: normalizeRadians(min, domain),
        lastMaximum: normalizeRadians(max, domain)
      };
    }
    const mean = (list: readonly number[]) => list.reduce((sum, item) => sum + item, 0) / list.length;
    return {
      value,
      sma: mean(smoothed),
      lastAverage: mean(values),
      lastMinimum: Math.min(...values),
      lastMaximum: Math.max(...values)
    };
  }

  /** How the values of a path are read: as plain numbers, compass directions or signed angles. */
  private resolveAngleDomain(path: string, unit: string): TAngleDomain {
    if (unit !== 'rad') return 'scalar';
    const incoming = historyPath(path);
    for (const candidate of this.signedAnglePaths) {
      if (incoming === historyPath(candidate)) {
        return 'signed';
      }
    }
    return 'direction';
  }

  ngOnDestroy(): void {
    for (const uuid of [...this.recordings.keys()]) this.stop(uuid);
  }
}
