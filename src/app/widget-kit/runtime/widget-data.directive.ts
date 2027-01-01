import { computed, Directive, DestroyRef, effect, inject, Injector, OnDestroy, Signal, signal, untracked, WritableSignal } from '@angular/core';
import { DatasetStreamService, IDatasetServiceDatapoint } from '../../core/history/dataset-stream.service';
import { IWidgetStaleness, WidgetStalenessTracker } from './widget-staleness-tracker.util';
import { isWildcardPath } from '../../core/utils/wildcard-path.util';
import { DataService, emptyPathUpdate, IPathStaleness, IPathUpdate } from '../../core/data/data.service';
import { UnitsService } from '../../core/data/units.service';
import { zonesFor } from '../../core/data/inverse-units';
import type { WidgetConfig } from '../../core/widget/widget-config';
import { NO_ZONES, type Reading, readingOf, zonesInUnit } from './widget-reading';
import { ISkMetadata, type ISkZone } from '../../core/interfaces/signalk-interfaces';
import { Observable, Observer, distinctUntilChanged, filter, map, of, sampleTime, switchMap, take, merge, Subscription } from 'rxjs';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';

/**
 * Receives one path update and the full path it is for (the configured path, or for a
 * wildcard key the path found under the prefix). Single-path widgets can ignore `path`.
 * When the widget's path is cleared, one empty update arrives with `path` `''`: drop all
 * the data that key delivered.
 * Return `false` for a path the widget does not use (a device it does not show, a metric it does
 * not read): its staleness then does not count for the widget's stale indicator.
 */
// Any return but `false` means the path is used; `unknown` keeps expression callbacks (e.g. `u => list.push(u)`) valid.
export type PathUpdateCallback = (update: IPathUpdate, path: string) => unknown;

/** The parts of a widget path config that shape its stream; together they form its signature. */
interface IStreamPathConfig {
  path: string;
  pathType?: string | null;
  sampleTime?: number;
  convertUnitTo?: string;
  source?: string | null;
  suppressBootstrapNull?: boolean;
}

/** What a path key of the widget reads now. */
interface IOpenPath {
  /** Which stream it is: another one means subscribing again. */
  signature: string;
  sub: Subscription;
  /**
   * The exact path's stream in `DataService`, kept while the path and source stay the same. It is a registration that
   * `DataService` holds until it is released. None for a wildcard.
   */
  base: { path: string; source: string; stream$: Observable<IPathUpdate> } | null;
}

/** A reading of the widget: the latest update of its path, and what the widget shows of it. */
interface IOpenReading {
  latest: WritableSignal<IPathUpdate | null>;
  reading: Signal<Reading<unknown>>;
  /** Whether the widget shows it now (`usedWhen`). */
  used: boolean;
  /** Whether the callback of the same path, if any, used the latest update. */
  usedByCallback: boolean;
}

const NOT_STALE: IWidgetStaleness = Object.freeze({ level: 'none', lastUpdate: null });
const PARTIALLY_STALE: IWidgetStaleness = Object.freeze({ level: 'partial', lastUpdate: null });

@Directive({
  selector: '[widget-data]',
  exportAs: 'widgetData'
})
/**
 * Data directive manages live data subscriptions for widget Signal K paths.
 *
 * Architecture:
 * - Each widget instance gets its own directive instance (no cross-widget sharing)
 * - One callback per path (subsequent observe() calls replace previous callback)
 * - Per-path base observable cache to avoid redundant DataService subscriptions
 * - Diff-based updates: only rebuilds subscriptions when path signatures change
 *
 * Key Features:
 * - A path is exact (`self.navigation.speedOverGround`) or a wildcard (`self.propulsion.*`).
 *   A wildcard delivers every path found under the prefix, sampled per path by its `sampleTime`
 *   (no unit conversion: the paths differ)
 * - Each update carries the path's value, zone state, staleness and Signal K metadata;
 *   `metaOf(pathKey)` gives an exact path's metadata as a signal (possible values, supportsPut)
 * - Fast first emission (take(1)) merged with sampled stream for immediate render
 * - Automatic unit conversion for numeric paths via UnitsService
 * - Staleness: a `staleness` signal (none / partial / all) from the paths the widget uses
 * - Path validation: null/undefined/empty paths trigger cleanup
 * - Signature tracking: path + pathType + sampleTime + convertUnitTo + source + bootstrap null policy
 *
 * Usage Pattern:
 * - Call reading(pathKey) for a value to show: a signal, that follows the config by itself
 * - Call observe(pathKey, callback) once per path whose every update matters (a history)
 * - Multiple paths require multiple observe() calls
 * - Config changes automatically trigger diff-based subscription updates
 * - All subscriptions auto-cleanup on directive destroy
 */
export class WidgetDataDirective implements OnDestroy {
  /** The widget's stream config. Only the readings follow it; subscriptions read it untracked, when they are built. */
  private readonly dataConfig = signal<WidgetConfig | undefined>(undefined);
  private readonly ignoreZones = computed(() => !!this.dataConfig()?.ignoreZones);
  private readonly dataService = inject(DataService);
  private readonly unitsService = inject(UnitsService);
  private readonly destroyRef = inject(DestroyRef);
  /** For the effects of the readings; resolves the dataset service on first use: most widgets show no chart. */
  private readonly injector = inject(Injector);
  /** Per exact path key, the latest Signal K metadata delivered. */
  private readonly metaSignals = new Map<string, WritableSignal<Readonly<ISkMetadata> | null>>();
  /** The paths the widget uses and which are stale. */
  private readonly staleTracker = new WidgetStalenessTracker();
  /**
   * How much of the data the widget uses is stale (Signal K Stale Data Detection): `all` when every
   * path it uses is, `partial` when some are. Recomputed only when a count changes. The host shows
   * `all` on the card; a widget may show `partial` itself, path by path. A lost connection is shown
   * once, on the dashboard, not per widget.
   */
  public readonly staleness = computed<IWidgetStaleness>(() => {
    const { stale, used } = this.staleTracker.counts();
    if (stale === 0) return NOT_STALE;
    if (stale < used) return PARTIALLY_STALE;
    return { level: 'all', lastUpdate: this.staleTracker.lastGoodReading() };
  });
  /** The callback of each observed path key. */
  private readonly callbacks = new Map<string, PathUpdateCallback>();
  /** The reading of each path key the widget asked one for. They stay while their path is cleared or changes. */
  private readonly readings = new Map<string, IOpenReading>();
  /** What each path key reads now. */
  private readonly openPaths = new Map<string, IOpenPath>();
  /**
   * Per wildcard key, the callback its subscription calls (swapped in place, never resubscribed)
   * and the updates waiting for the next sample.
   */
  private readonly wildcardCallbacks = new Map<string, { next: PathUpdateCallback; pending: Map<string, IPathUpdate> }>();

  /**
   * The data of an exact path, ready to show: value in the path's unit, zone state, zones and staleness
   * together, in one signal. The first choice to show a value. Call it once per path, in a field; it
   * follows the path, unit and `ignoreZones` the user sets, and is `received: false` while there is no
   * path. A path can be read and observed (`observe()`) at once. Its staleness counts for the widget's,
   * while `usedWhen` holds.
   *
   * @typeParam T The type of the value. By default a number, or a text in the units that are texts
   * (see `Reading`); `number` when the code sets the unit.
   * @param pathKey Path key in the widget config (`config.paths[pathKey]`); not a wildcard one.
   * @param usedWhen For what an option shows or hides: whether the widget shows it. It reads signals. Without
   * it, always. Only the one of the first call for a path key counts.
   * @returns A read-only signal of the reading, the same for each call.
   *
   * @example
   * protected readonly speed = this.data.reading('speedPath');
   * protected readonly heading = this.data.reading<number>('headingPath'); // always in degrees
   * protected readonly mode = this.data.reading<string>('modePath');
   * protected readonly depth = this.data.reading<number>('depthPath', () => this.cfg().depthEnable);
   */
  public reading<T = number | string>(pathKey: string, usedWhen?: () => boolean): Signal<Reading<T>> {
    let open = this.readings.get(pathKey);
    if (!open) {
      open = this.createReading(pathKey);
      this.readings.set(pathKey, open);
      this.follow(pathKey);
      // Observed before: the path now counts for the staleness, even if the callback does not use it.
      this.countReading(pathKey, open);
      if (usedWhen) this.followUse(pathKey, open, usedWhen);
    }
    return open.reading as Signal<Reading<T>>;
  }

  /**
   * Counts the path of a reading for the staleness while the widget shows it. In an effect, never at once:
   * `usedWhen` may read fields of the widget that come after the reading.
   */
  private followUse(pathKey: string, open: IOpenReading, usedWhen: () => boolean): void {
    effect(() => {
      const used = usedWhen();
      untracked(() => {
        open.used = used;
        this.countReading(pathKey, open);
      });
    }, { injector: this.injector });
  }

  /** Tells the staleness whether the path of a reading counts, once it delivered something. */
  private countReading(pathKey: string, open: IOpenReading): void {
    const path = this.openPaths.get(pathKey)?.base?.path;
    if (path && untracked(open.latest)) this.staleTracker.delivered(pathKey, path, open.used || open.usedByCallback);
  }

  private createReading(pathKey: string): IOpenReading {
    // Already observed: its latest update, instead of waiting for the next one.
    const latest = signal<IPathUpdate | null>(this.openPaths.get(pathKey)?.base ? this.staleTracker.only(pathKey) : null);
    /** The unit the values are converted to: only numbers are. */
    const unit = computed(() => {
      const path = this.dataConfig()?.paths?.[pathKey];
      return path?.pathType === 'number' ? path.convertUnitTo || null : null;
    });
    const reading = readingOf({ latest, unit, ignoreZones: this.ignoreZones }, this.unitsService);
    return { latest, reading, used: true, usedByCallback: false };
  }

  /** Subscribes a path key that has a reading to its path in the config, unless it already is. */
  private follow(pathKey: string): void {
    const pathCfg = untracked(this.dataConfig)?.paths?.[pathKey];
    const path = this.normalizePath(pathCfg?.path);
    if (!pathCfg || !path || isWildcardPath(path)) return;
    const streamCfg = { ...pathCfg, path };
    if (this.openPaths.get(pathKey)?.signature !== this.computePathSignature(streamCfg)) {
      this.open(pathKey, this.callbacks.get(pathKey), streamCfg);
    }
  }

  /**
   * The Signal K metadata of an exact path key that its reading does not carry (possible values,
   * `supportsPut`), as its updates deliver it: a signal for `computed()` and templates. `null` until the first update, or
   * when the path has none. A wildcard key's metadata comes with each update (`update.meta`).
   *
   * @param pathKey Path key in the widget config (`config.paths[pathKey]`).
   * @returns A read-only signal of the path's metadata.
   *
   * @example
   * choices = computed(() => this.streams.metaOf('controlPath')()?.possibleValues ?? []);
   */
  public metaOf(pathKey: string): Signal<Readonly<ISkMetadata> | null> {
    return this.metaSignal(pathKey).asReadonly();
  }

  /** A path key's metadata signal, made on first use. Setting the same object again notifies nobody. */
  private metaSignal(pathKey: string): WritableSignal<Readonly<ISkMetadata> | null> {
    let meta = this.metaSignals.get(pathKey);
    if (!meta) {
      meta = signal<Readonly<ISkMetadata> | null>(null);
      this.metaSignals.set(pathKey, meta);
    }
    return meta;
  }

  /** Ends what a path key reads, and forgets its staleness, metadata and wildcard callback. Its callback stays. */
  private close(pathKey: string): void {
    const open = this.openPaths.get(pathKey);
    open?.sub.unsubscribe();
    this.openPaths.delete(pathKey);
    this.forget(pathKey, open?.base ?? null);
  }

  private forget(pathKey: string, base: IOpenPath['base']): void {
    if (base) this.dataService.unsubscribePath(base.path, base.source);
    this.staleTracker.forget(pathKey);
    this.wildcardCallbacks.delete(pathKey);
    this.metaSignals.get(pathKey)?.set(null);
    this.readings.get(pathKey)?.latest.set(null);
  }

  ngOnDestroy(): void {
    for (const pathKey of [...this.openPaths.keys()]) this.close(pathKey);
  }

  /** Hands each update of an exact path to its reading and its callback, whichever the widget has. */
  private buildObserver(pathKey: string, path: string, next: PathUpdateCallback | undefined): Observer<IPathUpdate> {
    return {
      next: v => {
        this.metaSignal(pathKey).set(v?.meta ?? null);
        if (v?.staleness) this.staleTracker.arrive(pathKey, path, v);
        const reading = this.readings.get(pathKey);
        reading?.latest.set(v);
        const usedByCallback = !!next && next(v, path) !== false;
        if (reading) reading.usedByCallback = usedByCallback;
        this.staleTracker.delivered(pathKey, path, usedByCallback || !!reading?.used);
      },
      error: err => console.error('[Widget] Observer got an error: ' + err),
      complete: () => { }
    };
  }

  private computePathSignature(pathCfg: IStreamPathConfig): string {
    return [pathCfg.path, pathCfg.pathType ?? '', pathCfg.sampleTime, pathCfg.convertUnitTo, this.sourceOf(pathCfg), pathCfg.suppressBootstrapNull ? '1' : '0'].join('|');
  }

  private sourceOf({ source }: Pick<IStreamPathConfig, 'source'>): string {
    return source?.trim() || 'default';
  }

  private normalizePath(path: unknown): string | undefined {
    if (typeof path !== 'string') return undefined;
    const trimmed = path.trim();
    return trimmed.length ? trimmed : undefined;
  }

  /** Subscribes a path key, whose path is already trimmed, in place of what it read before. `next` is absent when only a reading takes it. */
  private open(pathKey: string, next: PathUpdateCallback | undefined, pathCfg: IStreamPathConfig): void {
    const { path } = pathCfg;
    const source = this.sourceOf(pathCfg);
    const signature = this.computePathSignature(pathCfg);
    if (isWildcardPath(path)) {
      this.close(pathKey);
      if (!next) return;
      this.openPaths.set(pathKey, { signature, sub: this.subscribeWildcard(pathKey, next, pathCfg, source), base: null });
      return;
    }

    const previous = this.openPaths.get(pathKey);
    previous?.sub.unsubscribe();
    // A value in the previous unit is not to be shown with the new one.
    if (previous?.signature !== signature) this.readings.get(pathKey)?.latest.set(null);
    let base = previous?.base ?? null;
    if (!base || base.path !== path || base.source !== source) {
      this.forget(pathKey, base);
      base = { path, source, stream$: this.dataService.subscribePath(path, source) };
    }

    const pathType = pathCfg.pathType ?? '';
    const convert = pathCfg.convertUnitTo;
    const suppressBootstrapNull = !!pathCfg.suppressBootstrapNull;
    const sample = this.sampleTimeOf(pathCfg);
    const toUnit = (val: number) => convert ? this.unitsService.convertToUnit(convert, val) : val;

    let data$: Observable<IPathUpdate> = base.stream$;

    if (suppressBootstrapNull) {
      // Drop only the LEADING (bootstrap) null values. Once a real value has been seen, let
      // everything through, later nulls included. A stale null always passes: the widget
      // must learn the data is stale.
      let seenNonNull = false;
      data$ = data$.pipe(filter(x => {
        if (x?.data?.value != null || x?.staleness?.stale) seenNonNull = true;
        return seenNonNull;
      }));
    }
    // Sample the RAW stream first, then convert units AFTER sampling.
    const initial$ = data$.pipe(take(1));
    const sampled$ = data$.pipe(sampleTime(sample));
    data$ = merge(initial$, sampled$);

    if (pathType === 'number') {
      data$ = data$.pipe(
        map(x => ({
          data: {
            value: x.data.value == null ? null : toUnit(x.data.value as number),
            // Keep the timestamp lazy: most widgets never read it, so no Date is built per emission.
            get timestamp() { return x.data.timestamp; }
          },
          state: x.state,
          // A stale value's last good value is shown in the same unit as a fresh one.
          staleness: typeof x.staleness?.lastValue === 'number'
            ? { ...x.staleness, lastValue: toUnit(x.staleness.lastValue) }
            : x.staleness,
          meta: x.meta
        } as IPathUpdate))
      );
    }

    const sub = data$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(this.buildObserver(pathKey, path, next));
    this.openPaths.set(pathKey, { signature, sub, base });
  }

  /**
   * Subscribes a wildcard path key to every path under its prefix. The paths already known are
   * delivered synchronously, before this returns, so a widget paints them in one pass (with none,
   * the first update is delivered at once). Then each path's latest update, at most once per
   * `sampleTime`, all paths together. No unit conversion: the paths differ.
   */
  private subscribeWildcard(pathName: string, next: PathUpdateCallback, pathCfg: IStreamPathConfig, source: string): Subscription {
    // Latest update per path since the last delivery: at most one per path per sampleTime.
    const pending = new Map<string, IPathUpdate>();
    const callback = { next, pending };
    this.wildcardCallbacks.set(pathName, callback);
    const sampleMs = this.sampleTimeOf(pathCfg);
    let timer: ReturnType<typeof setTimeout> | null = null;
    // Known paths arrive synchronously within subscribe(): delivered at once (one first paint).
    // With nothing known yet, the first update is delivered at once too; later ones are sampled.
    let subscribing = true;
    let delivered = false;
    // Staleness counts with the value, never before: otherwise the card and the readings in it would
    // disagree until the sample, and the masks would jump from one to the other.
    const deliver = (path: string, update: IPathUpdate) => {
      this.staleTracker.arrive(pathName, path, update);
      this.staleTracker.delivered(pathName, path, callback.next(update, path) !== false);
    };
    const deliverPending = () => {
      timer = null;
      for (const [path, update] of pending) deliver(path, update);
      pending.clear();
    };

    const sub = this.dataService.subscribePathTreeWithMeta(pathCfg.path, source)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ path, update }) => {
          if (subscribing || !delivered) {
            delivered = true;
            deliver(path, update);
            return;
          }
          pending.set(path, update);
          timer ??= setTimeout(deliverPending, sampleMs);
        },
        error: err => console.error('[Widget] Observer got an error: ' + err)
      });
    subscribing = false;
    sub.add(() => {
      if (timer !== null) clearTimeout(timer);
    });
    return sub;
  }

  /** The path's sample time in ms; 1000 when missing or not positive. */
  private sampleTimeOf(pathCfg: IStreamPathConfig): number {
    const sample = Number(pathCfg.sampleTime);
    return Number.isFinite(sample) && sample > 0 ? sample : 1000;
  }

  /**
   * Apply config changes with diff-based subscription management.
   * Called automatically by Host2 when widget config updates.
   *
   * Behavior:
  * - Compares path signatures (path + pathType + sampleTime + convertUnitTo + source + bootstrap null policy)
   * - Only rebuilds subscriptions for paths with changed signatures
   * - Removes subscriptions for deleted paths
   * - Preserves unchanged subscriptions for performance
   * - Cleans up invalid paths (null/undefined/empty)
   * - Defers subscription creation until observe() is called if no registrations exist
   *
   * Performance: Avoids unnecessary subscription churn during config edits
   *
   * @param cfg New widget config or undefined to clear all subscriptions
   * @internal Used by Host2 runtime - widgets should not call directly
   */
  public applyDataConfigDiff(cfg: WidgetConfig | undefined): void {
    const prevCfg = untracked(this.dataConfig);
    this.dataConfig.set(cfg);

    // With no previous paths, only the readings follow: the widget view will call observe and build on demand.
    if (!prevCfg || !prevCfg.paths || !Object.keys(prevCfg.paths).length) {
      for (const pathKey of this.readings.keys()) this.follow(pathKey);
      return;
    }
    if (!cfg || !cfg.paths) {
      // All removed
      for (const pathKey of [...this.openPaths.keys()]) this.close(pathKey);
      this.staleTracker.forgetAll();
      this.callbacks.clear();
      return;
    }
    const oldPaths = Object.keys(prevCfg.paths);
    const newPaths = Object.keys(cfg.paths);
    const removed = oldPaths.filter(p => !newPaths.includes(p));
    for (const r of removed) {
      this.close(r);
      this.callbacks.delete(r);
    }
    for (const p of newPaths) {
      const pathCfg = cfg.paths[p];
      const path = this.normalizePath(pathCfg?.path);
      const next = this.callbacks.get(p);
      const open = this.openPaths.get(p);
      if (!path) {
        this.close(p);
        // The path was cleared: tell the widget there is no data, so it doesn't keep the last value.
        if (open) next?.(emptyPathUpdate(), '');
        continue;
      }
      const streamCfg = { ...pathCfg, path };
      // Without a callback nor a reading, wait for observe().
      if ((next || this.readings.has(p)) && open?.signature !== this.computePathSignature(streamCfg)) this.open(p, next, streamCfg);
    }
  }

  /**
   * Observes a dataset (a chart's history then live points) and reports its source path's
   * staleness for the widget's stale indicator, like a path observed with `observe()`.
   * Unsubscribe the returned subscription to stop (e.g. before observing the dataset again);
   * the directive also stops it when the widget goes.
   *
   * @param uuid The dataset UUID.
   * @param next Receives the first batch of points (an array), then each live point.
   * @param onStaleness Receives the staleness of the source path with each of its updates: for `[kipStale]`, in a
   * widget that shows several datasets.
   * @returns The subscription, or null when the dataset does not exist (yet).
   *
   * @example
   * this.datasetSub?.unsubscribe();
   * this.datasetSub = this.streams.observeDataset(this.id(), pointOrBatch => this.plot(pointOrBatch));
   */
  public observeDataset(uuid: string, next: (pointOrBatch: IDatasetServiceDatapoint | IDatasetServiceDatapoint[]) => void,
    onStaleness?: (staleness: IPathStaleness) => void): Subscription | null {
    const datasets = this.injector.get(DatasetStreamService);
    const points$ = datasets.getDatasetBatchThenLiveObservable(uuid);
    if (!points$) return null;
    const key = `dataset:${uuid}`;
    const sub = points$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(next);
    const source$ = datasets.getDatasetSourceObservable(uuid);
    if (source$) {
      sub.add(source$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(update => {
        this.staleTracker.arrive(key, uuid, update);
        this.staleTracker.delivered(key, uuid, true);
        onStaleness?.(update.staleness);
      }));
    }
    sub.add(() => this.staleTracker.forget(key));
    return sub;
  }

  /**
   * The zones of the path that a chart draws. That path is not among the `paths` of the config: its values come from its
   * dataset, and so does its staleness for the widget (`observeDataset()`). Call it once, in a field.
   *
   * @param charted The path, its source and the unit of the chart; null for none.
   * @returns The zones in the unit of the chart, empty when the widget ignores zones: a signal, that follows the path.
   * @example private readonly zones = this.data.chartedZones(() => ({ path: this.cfg().path, source: null, unit: 'knots' }));
   */
  public chartedZones(charted: () => { path: string | null; source: string | null; unit: string | null }): Signal<readonly ISkZone[]> {
    const target = computed(() => {
      const { path, source } = charted();
      return { path: this.normalizePath(path), source: this.sourceOf({ source }) };
    }, { equal: (a, b) => a.path === b.path && a.source === b.source });
    const skZones = toSignal(
      toObservable(target, { injector: this.injector }).pipe(
        switchMap(({ path, source }) => path ? this.dataService.readPath(path, source) : of(null)),
        map(update => update?.meta?.zones),
        distinctUntilChanged()),
      { injector: this.injector });
    const unit = computed(() => charted().unit);
    return computed(() => {
      const zones = this.ignoreZones() ? null : skZones();
      const to = unit();
      if (!zones?.length) return NO_ZONES;
      return to ? zonesInUnit(zonesFor(zones, to), bound => this.unitsService.convertToUnit(to, bound)) : zones;
    });
  }

  /**
   * Register (idempotent) a consumer callback for a logical path key.
   *
   * DESIGN: Each widget instance gets its own directive instance. Only ONE callback
   * per path is supported - multiple calls with different callbacks will replace
   * the previous one. This simplifies subscription management and avoids callback
   * multiplexing complexity.
   *
   * Behavior:
   * - First call for a path builds subscription pipeline
   * - Subsequent calls with same callback are no-op (idempotent)
   * - Different callback for same path replaces the previous registration
   * - Invalid paths (null/empty) clear any existing subscription
  * - Pipeline rebuilds automatically when path config signature changes. Signature is made of: path, pathType, source, sampleTime, convertUnitTo, suppressBootstrapNull
   *
   * Lifecycle / Cleanup:
   * - Subscriptions auto-cleanup on directive destroy
   * - Config changes trigger diff-based subscription signature tracking
   * - Invalid paths immediately cleanup resources
   *
   * Best Practices:
   * 1. Call once per required path key in component initialization
   * 2. Keep callback stable (avoid recreating functions) to prevent unnecessary rebuilds
   * 3. Delegate heavy processing to signals/computed - keep callback lightweight
   * 4. No manual cleanup needed - directive handles lifecycle
   *
   * Wildcard paths: a config path ending in `*` (e.g. `self.propulsion.*`) observes every path
   * under the prefix. The callback's second argument names the path; the paths already known
   * arrive synchronously within this call, then each path's latest update at most once per the
   * path config's `sampleTime`, without unit conversion. Metadata changes arrive as updates too
   * (`update.meta`).
   *
   * Examples:
   * ```ts
   * // Wildcard: discover devices, then paint once
   * this.streams.observe('devices', (update, path) => this.enqueue(path, update));
   * this.flush();
   *
   * // Exact path: only for what needs each update, such as a history. To show the value, `reading()`.
   * this.streams.observe('speed', update => this.addSample(update.data.value)); // Auto unit-converted
   * ```
   *
   * @param pathName Logical path key from widget config (config.paths[pathName])
   * @param next Callback for each update and the path it is for (exact paths: unit conversion
   * and sampling applied)
   */
  public observe(pathName: string, next: PathUpdateCallback): void {
    const previous = this.callbacks.get(pathName);
    this.callbacks.set(pathName, next);

    const pathCfg = untracked(this.dataConfig)?.paths?.[pathName];
    const path = this.normalizePath(pathCfg?.path);
    if (!pathCfg || !path) {
      this.close(pathName);
      // Not in the config: the callback stays for a later one. There, but empty: the widget observes it again.
      if (pathCfg) this.callbacks.delete(pathName);
      return;
    }

    const streamCfg = { ...pathCfg, path };
    if (this.openPaths.get(pathName)?.signature === this.computePathSignature(streamCfg)) {
      // A wildcard swaps its callback in place: subscribing again would scan the whole cache again.
      const wildcardCallback = this.wildcardCallbacks.get(pathName);
      if (wildcardCallback) {
        wildcardCallback.next = next;
        // The new callback (e.g. a new device selection) gets each path's latest update, the ones
        // waiting for the sample included, and decides again which paths it uses.
        for (const [treePath, update] of wildcardCallback.pending) this.staleTracker.arrive(pathName, treePath, update);
        wildcardCallback.pending.clear();
        for (const [treePath, update] of this.staleTracker.latest(pathName)) {
          this.staleTracker.delivered(pathName, treePath, next(update, treePath) !== false);
        }
        return;
      }
      if (previous === next) return;
    }

    this.open(pathName, next, streamCfg);
  }
}
