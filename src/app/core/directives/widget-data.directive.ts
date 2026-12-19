import { computed, Directive, DestroyRef, inject, Injector, OnDestroy, Signal, signal, WritableSignal } from '@angular/core';
import { DatasetStreamService, IDatasetServiceDatapoint } from '../services/dataset-stream.service';
import { IWidgetStaleness, WidgetStalenessTracker } from '../utils/widget-staleness-tracker.util';
import { isWildcardPath } from '../utils/wildcard-path.util';
import { DataService, FRESH_STALENESS, IPathUpdate } from '../services/data.service';
import { UnitsService } from '../services/units.service';
import { IWidgetPath, IWidgetSvcConfig } from '../interfaces/widgets-interface';
import { ISkMetadata, States } from '../interfaces/signalk-interfaces';
import { Observable, Observer, filter, map, sampleTime, take, merge, Subscription } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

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
 *   `metaOf(pathKey)` gives an exact path's metadata as a signal (zones, possible values, supportsPut)
 * - Fast first emission (take(1)) merged with sampled stream for immediate render
 * - Automatic unit conversion for numeric paths via UnitsService
 * - Staleness: a `staleness` signal (none / partial / all) from the paths the widget uses
 * - Path validation: null/undefined/empty paths trigger cleanup
 * - Signature tracking: path + pathType + sampleTime + convertUnitTo + source + bootstrap null policy
 *
 * Usage Pattern:
 * - Call observe(pathKey, callback) once per required path
 * - Multiple paths require multiple observe() calls
 * - Config changes automatically trigger diff-based subscription updates
 * - All subscriptions auto-cleanup on directive destroy
 */
export class WidgetDataDirective implements OnDestroy {
  /** The widget's stream config; read when subscriptions are built, never observed. */
  private dataConfig: IWidgetSvcConfig | undefined;
  private readonly dataService = inject(DataService);
  private readonly unitsService = inject(UnitsService);
  private readonly destroyRef = inject(DestroyRef);
  /** Resolves the dataset service on first use: most widgets show no chart. */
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
  // Base raw observables per logical path key
  private streams: Map<string, Observable<IPathUpdate>> | undefined;
  private registrations: { pathName: string; next: PathUpdateCallback }[] = [];
  /**
   * Per wildcard key, the callback its subscription calls (swapped in place, never resubscribed)
   * and the updates waiting for the next sample.
   */
  private readonly wildcardCallbacks = new Map<string, { next: PathUpdateCallback; pending: Map<string, IPathUpdate> }>();
  // Active subscriptions per path (so we can surgically unsubscribe changed/removed paths)
  private subscriptions = new Map<string, { sub: Subscription; signature: string }>();
  // Track identity of the cached base observable (path + normalized source) per path key
  private baseSignatures = new Map<string, string>();
  // The (path, source) actually passed to dataService.subscribePath() per path key, so
  // it can be released via dataService.unsubscribePath() when replaced or removed -
  // otherwise DataService's shared registration for it is retained for the app's lifetime
  // regardless of how many times widgets pointed at it come and go.
  private baseIdentities = new Map<string, { path: string; source: string }>();

  /**
   * The Signal K metadata of an exact path key (zones, possible values, display scale…), as its
   * updates deliver it: a signal for `computed()` and templates. `null` until the first update, or
   * when the path has none. A wildcard key's metadata comes with each update (`update.meta`).
   *
   * @param pathKey Path key in the widget config (`config.paths[pathKey]`).
   * @returns A read-only signal of the path's metadata.
   *
   * @example
   * zones = computed(() => this.streams.metaOf('gaugePath')()?.zones ?? []);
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

  /** Release this path key's DataService base registration, if it currently holds one. */
  private releaseBase(pathName: string): void {
    // The path key no longer reads that data: drop its staleness and wildcard callback with it.
    this.staleTracker.forget(pathName);
    this.wildcardCallbacks.delete(pathName);
    this.metaSignals.get(pathName)?.set(null);
    const identity = this.baseIdentities.get(pathName);
    if (identity) {
      this.dataService.unsubscribePath(identity.path, identity.source);
      this.baseIdentities.delete(pathName);
    }
  }

  ngOnDestroy(): void {
    for (const pathName of [...this.baseIdentities.keys()]) {
      this.releaseBase(pathName);
    }
  }

  /** Build a simple Observer wrapper for a given path key. */
  private buildObserver(pathKey: string, path: string, next: PathUpdateCallback): Observer<IPathUpdate> {
    return {
      next: v => {
        this.metaSignal(pathKey).set(v?.meta ?? null);
        if (v?.staleness) this.staleTracker.arrive(pathKey, path, v);
        this.staleTracker.delivered(pathKey, path, next(v, path) !== false);
      },
      error: err => console.error('[Widget] Observer got an error: ' + err),
      complete: () => { }
    };
  }

  private computePathSignature(pathCfg: IStreamPathConfig): string {
    const normalizedPath = this.normalizePath(pathCfg.path) ?? '';
    const src = (pathCfg.source?.trim() || 'default');
    return [normalizedPath, pathCfg.pathType ?? '', pathCfg.sampleTime, pathCfg.convertUnitTo, src, pathCfg.suppressBootstrapNull ? '1' : '0'].join('|');
  }

  private computeBaseKey(path: string, source?: string | null): string {
    const normalizedPath = this.normalizePath(path) ?? '';
    const src = (source?.trim() || 'default');
    return `${normalizedPath}|${src}`;
  }

  private normalizePath(path: unknown): string | undefined {
    if (typeof path !== 'string') return undefined;
    const trimmed = path.trim();
    return trimmed.length ? trimmed : undefined;
  }

  private getPathKeys(paths: IWidgetSvcConfig['paths']): string[] {
    if (!paths) return [];
    if (Array.isArray(paths)) {
      return paths.map((pathCfg, index) => {
        const id = typeof pathCfg.pathID === 'string' ? pathCfg.pathID.trim() : '';
        return id || String(index);
      });
    }
    return Object.keys(paths);
  }

  private getPathConfig(paths: IWidgetSvcConfig['paths'], pathKey: string): IWidgetPath | undefined {
    if (!paths) return undefined;
    if (Array.isArray(paths)) {
      const byId = paths.find((pathCfg) => typeof pathCfg.pathID === 'string' && pathCfg.pathID.trim() === pathKey);
      if (byId) {
        return byId;
      }
      const index = Number(pathKey);
      if (Number.isInteger(index) && index >= 0) {
        return paths[index];
      }
      return undefined;
    }
    return paths[pathKey];
  }

  private ensureStreamsMap(): void {
    if (!this.streams) this.streams = new Map<string, Observable<IPathUpdate>>();
  }

  /** Create (or reuse) base observable, assemble pipeline, and subscribe with diff-aware replacement. */
  private buildAndSubscribe(pathName: string, next: PathUpdateCallback, pathCfg: IStreamPathConfig): void {
    const normalizedPath = this.normalizePath(pathCfg.path);
    if (!normalizedPath) {
      const existing = this.subscriptions.get(pathName);
      if (existing) existing.sub.unsubscribe();
      this.subscriptions.delete(pathName);
      this.streams?.delete(pathName);
      this.baseSignatures.delete(pathName);
      this.releaseBase(pathName);
      return;
    }

    const source = pathCfg.source?.trim() || 'default';
    if (isWildcardPath(normalizedPath)) {
      this.subscribeWildcard(pathName, next, { ...pathCfg, path: normalizedPath }, source);
      return;
    }

    // Build base observable if missing, or refresh when path/source changed
    this.ensureStreamsMap();
    const baseKey = this.computeBaseKey(normalizedPath, pathCfg.source);
    const currentBaseKey = this.baseSignatures.get(pathName);
    if (!this.streams!.has(pathName) || currentBaseKey !== baseKey) {
      this.releaseBase(pathName);
      this.streams!.set(pathName, this.dataService.subscribePath(normalizedPath, source));
      this.baseSignatures.set(pathName, baseKey);
      this.baseIdentities.set(pathName, { path: normalizedPath, source });
    }
    const base$ = this.streams!.get(pathName)!;

    const pathType = pathCfg.pathType ?? '';
    const convert = pathCfg.convertUnitTo;
    const suppressBootstrapNull = !!pathCfg.suppressBootstrapNull;
    const sample = this.sampleTimeOf(pathCfg);
    const toUnit = (val: number) => convert ? this.unitsService.convertToUnit(convert, val) : val;

    let data$: Observable<IPathUpdate> = base$;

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

    const observer = this.buildObserver(pathName, normalizedPath, next);
    const sub = data$
      .pipe(
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(observer);
    this.replaceSubscription(pathName, sub, { ...pathCfg, path: normalizedPath });
  }

  /**
   * Subscribes a wildcard path key to every path under its prefix. The paths already known are
   * delivered synchronously, before this returns, so a widget paints them in one pass (with none,
   * the first update is delivered at once). Then each path's latest update, at most once per
   * `sampleTime`, all paths together. No unit conversion: the paths differ.
   */
  private subscribeWildcard(pathName: string, next: PathUpdateCallback, pathCfg: IStreamPathConfig, source: string): void {
    // A key that read an exact path before holds a DataService registration: release it.
    this.streams?.delete(pathName);
    this.baseSignatures.delete(pathName);
    this.releaseBase(pathName);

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
    const deliverPending = () => {
      timer = null;
      for (const [path, update] of pending) this.staleTracker.delivered(pathName, path, callback.next(update, path) !== false);
      pending.clear();
    };

    const sub = this.dataService.subscribePathTreeWithMeta(pathCfg.path, source)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ path, update }) => {
          // Staleness counts at once: the host's indicator does not wait for the sample.
          this.staleTracker.arrive(pathName, path, update);
          if (subscribing || !delivered) {
            delivered = true;
            this.staleTracker.delivered(pathName, path, callback.next(update, path) !== false);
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
    this.replaceSubscription(pathName, sub, pathCfg);
  }

  /** The path's sample time in ms; 1000 when missing or not positive. */
  private sampleTimeOf(pathCfg: IStreamPathConfig): number {
    const sample = Number(pathCfg.sampleTime);
    return Number.isFinite(sample) && sample > 0 ? sample : 1000;
  }

  /** Keeps `sub` as the path key's subscription, ending the one it replaces. */
  private replaceSubscription(pathName: string, sub: Subscription, pathCfg: IStreamPathConfig): void {
    const signature = this.computePathSignature(pathCfg);
    const existing = this.subscriptions.get(pathName);
    if (existing) existing.sub.unsubscribe();
    this.subscriptions.set(pathName, { sub, signature });
  }

  /**
   * Programmatically set widget configuration for the data directive.
   *
   * This is a manual config injection mechanism primarily used when widgets are
   * embedded and require hardcoded or parent component configuration management.
   *
   * Behavior:
   * - Updates the internal config immediately
   * - Does NOT trigger automatic subscription updates (unlike applyDataConfigDiff)
   * - Widgets must call observe() after setDataConfig() to establish subscriptions
   * - Useful for runtime config injection without Host2 dependency
   *
   * Usage Patterns:
   * ```ts
   * // Embedded widget scenario
   * const streams = inject(WidgetDataDirective);
   * streams.setDataConfig(myWidgetConfig);
   * streams.observe('primaryPath', data => this.handleData(data));
   *
   * // Dynamic config updates
   * streams.setDataConfig(newConfig);
   * streams.observe('newPath', callback); // Creates subscription with new config
   * ```
   *
   * Note: For regular widgets, use WidgetRuntimeDirective which automatically
   * handles stream lifecycle management and config changes.
   *
   * @param cfg Widget service config or undefined to clear configuration
   * @public For manual config injection in embedded/hardcoded contexts such the
   * Widget-autopilot widget in route mode.
   */
  public setDataConfig(cfg: IWidgetSvcConfig | undefined) {
    this.dataConfig = cfg;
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
  public applyDataConfigDiff(cfg: IWidgetSvcConfig | undefined): void {
    const prevCfg = this.dataConfig;
    this.dataConfig = cfg;

    // If no previous config just exit (widget view will call observe and build on demand)
    if (!prevCfg || !prevCfg.paths || !this.getPathKeys(prevCfg.paths).length) return;
    if (!cfg || !cfg.paths) {
      // All removed
      this.subscriptions.forEach(s => s.sub.unsubscribe());
      this.subscriptions.clear();
      this.streams = undefined;
      this.baseSignatures.clear();
      for (const pathName of [...this.baseIdentities.keys()]) {
        this.releaseBase(pathName);
      }
      this.staleTracker.forgetAll();
      this.registrations = [];
      return;
    }
    const oldPaths = this.getPathKeys(prevCfg.paths);
    const newPaths = this.getPathKeys(cfg.paths);
    const removed = oldPaths.filter(p => !newPaths.includes(p));
    for (const r of removed) {
      const existing = this.subscriptions.get(r);
      if (existing) existing.sub.unsubscribe();
      this.subscriptions.delete(r);
      this.streams?.delete(r);
      this.baseSignatures.delete(r);
      this.releaseBase(r);
      this.registrations = this.registrations.filter(x => x.pathName !== r);
    }
    for (const p of newPaths) {
      const pathCfg = this.getPathConfig(cfg.paths, p);
      const normalizedPath = this.normalizePath(pathCfg?.path);
      if (!normalizedPath) {
        const existing = this.subscriptions.get(p);
        if (existing) {
          existing.sub.unsubscribe();
          // The path was cleared: tell the widget there is no data, so it doesn't keep the last value.
          this.registrations.find(r => r.pathName === p)?.next({ data: { value: null, timestamp: null }, state: States.Normal, staleness: FRESH_STALENESS, meta: null }, '');
        }
        this.subscriptions.delete(p);
        this.streams?.delete(p);
        this.baseSignatures.delete(p);
        this.releaseBase(p);
        continue;
      }
      const normalizedCfg = { ...pathCfg, path: normalizedPath };
      const sig = this.computePathSignature(normalizedCfg);
      const existing = this.subscriptions.get(p);
      if (!existing || existing.signature !== sig) {
        // Replace existing subscription if present; otherwise wait for observe()
        if (existing) {
          existing.sub.unsubscribe();
          this.subscriptions.delete(p);
        }
        // Defer base observable creation/refresh to buildAndSubscribe(), which
        // will reuse the cached base when base identity (path+source) is unchanged.
        const reg = this.registrations.find(r => r.pathName === p);
        if (reg) this.buildAndSubscribe(p, reg.next, normalizedCfg);
      }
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
   * @returns The subscription, or null when the dataset does not exist (yet).
   *
   * @example
   * this.datasetSub?.unsubscribe();
   * this.datasetSub = this.streams.observeDataset(this.id(), pointOrBatch => this.plot(pointOrBatch));
   */
  public observeDataset(uuid: string, next: (pointOrBatch: IDatasetServiceDatapoint | IDatasetServiceDatapoint[]) => void): Subscription | null {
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
      }));
    }
    sub.add(() => this.staleTracker.forget(key));
    return sub;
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
   * // Single path numeric widget
   * this.streams.observe('speed', update => {
   *   this.speed.set(update.data.value as number); // Auto unit-converted
   * });
   *
   * // Multiple paths - call observe() once per path
   * this.streams.observe('windSpeed', update => this.windSpeed.set(update.data.value));
   * this.streams.observe('windAngle', update => this.windAngle.set(update.data.value));
   * this.streams.observe('boatSpeed', update => {
   *   let myValue: number;
   *   // custom processing
   *   this.boatSpeed.set(myValue);
   * });
   * ```
   *
   * @param pathName Logical path key from widget config (config.paths[pathName])
   * @param next Callback for each update and the path it is for (exact paths: unit conversion
   * and sampling applied)
   */
  public observe(pathName: string, next: PathUpdateCallback): void {
    // Capture previous callback before replacing registration
    const prevReg = this.registrations.find(r => r.pathName === pathName)?.next;
    // Replace any existing registration for this path (one callback per path)
    this.registrations = this.registrations.filter(r => r.pathName !== pathName);
    this.registrations.push({ pathName, next });

    const cfg = this.dataConfig;
    const pathCfg = this.getPathConfig(cfg?.paths, pathName);
    if (!cfg || !pathCfg) {
      // Config missing - cleanup existing subscription but keep registration for later
      const existing = this.subscriptions.get(pathName);
      if (existing) {
        existing.sub.unsubscribe();
        this.subscriptions.delete(pathName);
        this.streams?.delete(pathName);
        this.baseSignatures.delete(pathName);
        this.releaseBase(pathName);
      }
      return;
    }

    const normalizedPath = this.normalizePath(pathCfg?.path);
    if (!normalizedPath) {
      // Invalid path - cleanup subscription and remove registration
      const existing = this.subscriptions.get(pathName);
      if (existing) {
        existing.sub.unsubscribe();
        this.subscriptions.delete(pathName);
        this.streams?.delete(pathName);
        this.baseSignatures.delete(pathName);
        this.releaseBase(pathName);
      }
      this.registrations = this.registrations.filter(r => r.pathName !== pathName);
      return;
    }

    const normalizedCfg = { ...pathCfg, path: normalizedPath };
    const sig = this.computePathSignature(normalizedCfg);
    const existing = this.subscriptions.get(pathName);
    // If signature unchanged but callback changed, rebuild to swap observer; otherwise keep.
    // A wildcard swaps its callback in place: rebuilding would scan the whole cache again.
    const wildcardCallback = existing?.signature === sig ? this.wildcardCallbacks.get(pathName) : undefined;
    if (wildcardCallback) {
      wildcardCallback.next = next;
      // The new callback (e.g. a new device selection) gets each path's latest update, the ones
      // waiting for the sample included, and decides again which paths it uses.
      wildcardCallback.pending.clear();
      for (const [path, update] of this.staleTracker.latest(pathName)) {
        this.staleTracker.delivered(pathName, path, next(update, path) !== false);
      }
      return;
    }
    if (existing && existing.signature === sig && prevReg === next) return;

    this.buildAndSubscribe(pathName, next, normalizedCfg);
  }
}
