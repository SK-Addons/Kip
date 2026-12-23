import { DestroyRef, inject, OnDestroy, Service } from '@angular/core';
import type { PathValue } from '@signalk/server-api';
import { Observable, BehaviorSubject, ReplaySubject, Subject, map, combineLatest, interval, Subscription, filter, skip } from 'rxjs';
import { ISkPathData, IPathValueData, IPathMetaData, IMeta, IPathUpdateEvent } from "../interfaces/app-interfaces";
import { ISkMetadata, ISignalKNotification, States, TState } from '../interfaces/signalk-interfaces'
import { SignalKDeltaService } from '../signalk/signalk-delta.service';
import { ConnectionStateMachine } from '../signalk/connection-state-machine.service';
import { cloneDeep, isEqual, merge } from 'lodash-es';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { SignalKSubscriptionService } from '../signalk/signalk-subscription.service';

const SELFROOTDEF = "self";

export interface IPathUpdate {
  data: IPathData;
  /** The state of the data sent by SK, as per server Zones definitions. Defaults to 'normal' if no zones are defined, or if the value does not match any zone. */
  state: TState;
  /** Whether Signal K timed the value out (Stale Data Detection). Tells a stale `null` from a `null` the source sent. */
  staleness: IPathStaleness;
  /**
   * The path's Signal K metadata (units, displayName, zones, displayScale…), or `null` when none.
   * Shared with the cache: read it, never mutate it. A metadata change emits a new update with
   * the same value and a new `meta` object.
   */
  meta: Readonly<ISkMetadata> | null;
};

/**
 * Staleness of a path value, as Signal K server's Stale Data Detection reports it.
 * When `stale` is true, `data.value` is `null` and `data.timestamp` is the time of the
 * source's last good reading.
 */
export interface IPathStaleness {
  /** True when Signal K declared the value stale. */
  stale: boolean;
  /** When Signal K declared the value stale; `null` while fresh. */
  since: Date | null;
  /**
   * While stale: the last good value, in the same unit as `data.value`, for a widget that keeps
   * showing it marked as stale; `null` while fresh or when unknown.
   */
  lastValue: unknown;
}

/** Shared staleness of every fresh value, so fresh updates allocate nothing for it. */
export const FRESH_STALENESS: IPathStaleness = Object.freeze({ stale: false, since: null, lastValue: null });

/**
 * The update of a path that has no data: no value yet, or no more.
 *
 * @returns A new update, with no value.
 * @example registration.next(emptyPathUpdate());
 */
export function emptyPathUpdate(): IPathUpdate {
  return { data: { value: null, timestamp: null }, state: States.Normal, staleness: FRESH_STALENESS, meta: null };
}

/**
 * The staleness of a stored path or source value, as widgets receive it.
 *
 * @param staleSince When Signal K declared it stale (`staleSince`, `sourceStaleSince`); undefined while fresh.
 * @param lastValue The last good value kept while stale.
 * @returns `FRESH_STALENESS` while fresh.
 * @example toStaleness(source.sourceStaleSince, source.sourceLastValue)
 */
export const toStaleness = (staleSince: string | undefined, lastValue: unknown): IPathStaleness =>
  staleSince ? { stale: true, since: new Date(staleSince), lastValue: lastValue ?? null } : FRESH_STALENESS;

/** What a registration's data subject carries: the value, its staleness and the path metadata, emitted together. */
interface IPathSample {
  data: IPathData;
  staleness: IPathStaleness;
  meta: Readonly<ISkMetadata> | null;
}

interface IPathData {
  /** The path value */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  value: any;
  /** The value's timestamp Date Object (in Zulu time). */
  timestamp: Date | null;
}
export interface IDataState {
  path: string;
  state: TState
}

// Validation of Signal K RFC3339S datetype format
const isRfc3339StringDate = (date: Date | string): boolean => {
  if (isFinite(+(date instanceof Date ? date : new Date(date)))) {
    // eslint-disable-next-line no-useless-escape
    const rfc3339 = new RegExp("^([0-9]+)-(0[1-9]|1[012])-(0[1-9]|[12][0-9]|3[01])[Tt]([01][0-9]|2[0-3]):([0-5][0-9]):([0-5][0-9]|60)(\.[0-9]+)?(([Zz])|([\+|\-]([01][0-9]|2[0-3]):[0-5][0-9]))$");
    if (rfc3339.test(date as string)) {
      return true;
    } else {
      return false;
    }
  } else {
    return false;
  }
};

// Translate units from sk metadata to appropriate type category
const typeFromUnits = (units: string): string | undefined => {
  if (!units) {
    return undefined;
  }
  // So far the only thing that has units and isn't a number is a Date.
  if (units === "RFC 3339 (UTC)") {
    return "Date";
  }
  return "number";
};

/**
 * Builds an {@link IPathData} whose `timestamp` Date is created lazily and memoized on first
 * access. This runs on the hot path (once per delta per registered path), and the large majority
 * of consumers (numeric gauges, charts, text) only ever read `value` and never touch `timestamp`,
 * so deferring the `new Date(...)` avoids a short-lived allocation per delta and the GC pressure it
 * causes over long sessions on low-power devices. The public `Date | null` contract is preserved.
 */
const buildPathData = (value: unknown, rawTimestamp: string | number | Date | null | undefined): IPathData => {
  let cached: Date | null | undefined;
  return {
    value,
    get timestamp(): Date | null {
      if (cached === undefined) {
        cached = rawTimestamp ? new Date(rawTimestamp) : null;
      }
      return cached;
    }
  };
};

/**
 * The `IPathRegistration` interface represents a registration object used to track a path's Subjects.
 * Each registration is used to share the same Subject with multiple Observers.
 * The `subscribePath()` and `unsubscribePath()` methods return the registration's subject as an Observable.
 *
 * @property {string} path - A Signal K path.
 * @property {string} source - The Signal K data path source. This is used when multiple sources exist for the same path. If set, the Signal K default source will be ignored.
 * @property {BehaviorSubject<IPathSample>} _pathData$ - A BehaviorSubject of the private path value and its staleness.
 * @property {BehaviorSubject<TState>} _pathState$ - A BehaviorSubject of the private path data state property.
 * @property {BehaviorSubject<IPathUpdate>} pathDataUpdate$ - A BehaviorSubject that contains path value and value state.
 *
 * @interface IPathRegistration
 */
interface IPathRegistration {
  path: string;
  source: string;
  /** Number of live callers sharing this registration; only torn down at 0 (see unsubscribePath). */
  refCount: number;
  _pathData$: BehaviorSubject<IPathSample>;
  _pathState$: BehaviorSubject<TState>;
  pathDataUpdate$: BehaviorSubject<IPathUpdate>;
  combinedSub?: Subscription; // explicit subscription for combined$ to allow manual teardown
}

export interface IDeltaUpdate {
  value: number;
  timestamp: number;
}

export interface IPathUpdateWithPath {
  path: string;
  update: IPathUpdate;
}

@Service({ autoProvided: false })
export class DataService implements OnDestroy {
  private delta = inject(SignalKDeltaService);
  private readonly _destroyRef = inject(DestroyRef);
  /**
   * Global data freshness guard, passed through from the connection layer: true while KIP has
   * lost its live data stream. Combine it with `IPathUpdate.staleness` to know if a value is current.
   */
  public readonly dataStreamLost = inject(ConnectionStateMachine).dataStreamLost;

  // Performance stats
  private _deltaUpdatesCounter = 0;
  private _deltaUpdatesSubject = new ReplaySubject<IDeltaUpdate>(10);

  // Full skData updates for data-browser component
  private _isSkDataFullTreeActive = false;
  private _skDataSubject$ = new BehaviorSubject<ISkPathData[]>([]);
  private _skDataEmitTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly _skDataEmitIntervalMs = 200;

  // Full skMeta updates for Zones component
  private _dataServiceMeta: IPathMetaData[] = [];
  /** Map of meta entries by path to dedupe full-tree meta updates. */
  private _dataServiceMetaByPath = new Map<string, IPathMetaData>();
  private _isSkMetaFullTreeActive = false;
  private _dataServiceMetaSubject$ = new BehaviorSubject<IPathMetaData[]>([]);

  // Notifications
  private _skNotificationMsg$ = new Subject<PathValue>();
  private _skNotificationMeta$ = new Subject<IMeta>();
  private _pathUpdates$ = new Subject<IPathUpdateEvent>();
  private readonly _pathsRemoved$ = new Subject<readonly string[]>();

  // Service data variables
  private _selfUrn = 'self'; // self urn, should get updated on first delta or rest call.
  private _skData = new Map<string, ISkPathData>(); // Local map of paths containing received Signal K Data and used to source Observers
  /** Notification states received before a path exists in `_skData`, keyed by normalized full path. */
  private _pendingPathStates = new Map<string, TState>();
  /** Full-tree cache (mutated in place); subscribers must not rely on array identity changes. */
  private _skDataArrayCache: ISkPathData[] = [];
  /** Path -> index lookup for `_skDataArrayCache` to enable O(1) upsert. */
  private _skDataIndexByPath = new Map<string, number>();
  private _pathRegister: IPathRegistration[] = []; // List of paths used by Kip (Widgets or App (Notifications and such))
  /** Path -> registrations index for fast lookups during updates. */
  private _pathRegisterByPath = new Map<string, IPathRegistration[]>();
  /**
   * Object path -> paths flattened out of it, both as full paths. Lets a `null` the source sends
   * for a whole object (e.g. `self.navigation.position`) reach its leaves (`...latitude`).
   */
  private _objectLeaves = new Map<string, Set<string>>();

  constructor() {
    // KIP stopped receiving remote sources (D19): what it received from them goes.
    toObservable(inject(SignalKSubscriptionService).subscription)
      .pipe(skip(1), filter(subscription => subscription === 'self'), takeUntilDestroyed(this._destroyRef))
      .subscribe(() => this.removeRemoteContexts());

    // Emit Delta message update counter every second (RxJS based)
    interval(1000).pipe(takeUntilDestroyed(this._destroyRef)).subscribe(() => {
      const update: IDeltaUpdate = { timestamp: Date.now(), value: this._deltaUpdatesCounter };
      this._deltaUpdatesSubject.next(update);
      this._deltaUpdatesCounter = 0;
    });

    // Observer of Delta service data path updates
    this.delta.subscribeDataPathsUpdates().pipe(takeUntilDestroyed(this._destroyRef)).subscribe((dataPath: IPathValueData) => {
      this.updatePathData(dataPath);
    });

    // Observer of Delta service Metadata updates
    this.delta.subscribeMetadataUpdates().pipe(takeUntilDestroyed(this._destroyRef)).subscribe((deltaMeta: IMeta) => {
      this.setMeta(deltaMeta);
    })

    // Observer router of Delta service Notification updates
    this.delta.subscribeNotificationsUpdates().pipe(takeUntilDestroyed(this._destroyRef)).subscribe((msg: PathValue) => {
      const cleanedPath = msg.path.replace('notifications.', 'self.');
      const nextState = (msg.value as ISignalKNotification).state;

      const pathItem = this._skData.get(cleanedPath);
      if (pathItem && pathItem.state !== nextState) {
        pathItem.state = nextState;

        this._pathUpdates$.next({
          fullPath: cleanedPath,
          kind: 'state'
        });

        const pathRegisterItems = this._pathRegisterByPath.get(cleanedPath);
        if (pathRegisterItems?.length) {
          for (const registration of pathRegisterItems) {
            registration._pathState$.next(pathItem.state);
          }
        }
      } else if (!pathItem) {
        this._pendingPathStates.set(cleanedPath, nextState);
      }

      this._skNotificationMsg$.next(msg);
    });

    // Observer of vessel Self URN updates
    this.delta.subscribeSelfUpdates().pipe(takeUntilDestroyed(this._destroyRef)).subscribe(self => {
      this.setSelfUrn(self);
    });
  }

  /**
   * Returns an Observable emitting the total amount of the Signal K Delta messages received
   * every second. Upon subscription, the Observable will automatically return
   * the last 60 seconds of captured data, followed by live data updates every seconds.
   *
   *
   * @return {*}  {Observable<number>} Count of delta messages received in the last second.
   * @memberof SignalKDataService
   */
  public getSignalkDeltaUpdateStatistics(): Observable<IDeltaUpdate> {
    return this._deltaUpdatesSubject.asObservable();
  }

  /**
   * Removes cached data, metadata, and pending notification state for every
   * path under a given context (e.g. an AIS target evicted elsewhere).
   * A widget reading one of its paths shows no value; its subscription stays
   * (see unsubscribePath) and takes new deltas if the context comes back.
   *
   * A no-op for the self context - self path data is never "evicted" the way an
   * AIS-like context is, so this guards against a future caller wiping the
   * boat's own live instrument data by mistake.
   *
  * @param {string} context Signal K context, e.g. "vessels.urn:mrn:imo:mmsi:123456789".
  * @returns {void}
  *
  * @example
  * // Remove all cached path/meta entries for one AIS context after track eviction.
  * dataService.removePathsForContext('vessels.urn:mrn:imo:mmsi:123456789');
   */
  public removePathsForContext(context: string): void {
    if (context === SELFROOTDEF || context === this._selfUrn) return;
    const prefix = `${context}.`;
    this.removePaths(path => path.startsWith(prefix));
  }

  /** Drops what KIP no longer receives: every context but this vessel's (other vessels, AIS, DSC…). */
  private removeRemoteContexts(): void {
    const selfPrefix = `${SELFROOTDEF}.`;
    this.removePaths(path => !path.startsWith(selfPrefix));
  }

  /** Emits the paths whose data was just removed, so the services that keep their own copy of it follow. */
  public readonly pathsRemoved$: Observable<readonly string[]> = this._pathsRemoved$.asObservable();

  /**
   * Removes cached data, metadata and pending notification state of the paths that match. A widget reading one of
   * them shows no value, as at a start: nothing will update it any more. `pathsRemoved$` tells the other services.
   */
  private removePaths(matches: (path: string) => boolean): void {
    const removed: string[] = [];

    for (const path of this._skData.keys()) {
      if (matches(path)) {
        this._skData.delete(path);
        removed.push(path);
      }
    }
    const removedSkData = removed.length > 0;

    for (const registration of this._pathRegister) {
      if (!matches(registration.path)) continue;
      const empty = emptyPathUpdate();
      registration._pathData$.next({ data: empty.data, staleness: empty.staleness, meta: empty.meta });
      registration._pathState$.next(empty.state);
    }

    for (const path of this._pendingPathStates.keys()) {
      if (matches(path)) this._pendingPathStates.delete(path);
    }

    for (const path of this._objectLeaves.keys()) {
      if (matches(path)) this._objectLeaves.delete(path);
    }

    if (removedSkData && this._isSkDataFullTreeActive) {
      // _skData already had the matching entries removed above, so rebuilding
      // from it here also drops them from the array cache and its index.
      this.refreshSkDataCache();
      this.scheduleSkDataFullTreeEmit();
    }

    let removedMeta = false;
    for (const path of this._dataServiceMetaByPath.keys()) {
      if (matches(path)) {
        this._dataServiceMetaByPath.delete(path);
        removedMeta = true;
      }
    }

    if (removedMeta) {
      this._dataServiceMeta = Array.from(this._dataServiceMetaByPath.values());
      if (this._isSkMetaFullTreeActive) {
        this._dataServiceMetaSubject$.next(this._dataServiceMeta);
      }
    }

    if (removedSkData) this._pathsRemoved$.next(removed);
  }

  /**
  * Releases one caller's hold on a subscribePath(path, source) registration.
  * subscribePath() shares a single registration between every caller that
  * asks for the same (path, source) pair, so this only actually completes
  * the underlying Subjects and removes the registration once every caller
  * that obtained it has released it (refCount reaches 0) - releasing it
  * while another caller is still using it would silently kill their live
  * data with no warning.
  *
  * @param {string} path Full Signal K path, e.g. "self.navigation.speedOverGround".
  * @param {string} source Specify path source key or use.
  * @returns {void}
  *
  * @example
  * // Release one consumer of a shared (path, source) registration.
  * dataService.unsubscribePath('self.navigation.speedOverGround', 'default');
  */
  public unsubscribePath(path: string, source: string): void {
    const registrations = this._pathRegisterByPath.get(path);
    if (!registrations?.length) return;

    const pathIndex = registrations.findIndex(registration => registration.source === source);
    if (pathIndex === -1) return;

    const registration = registrations[pathIndex];
    registration.refCount--;
    if (registration.refCount > 0) return;

    // Ensure all observables are completed to avoid memory leaks
    registration.combinedSub?.unsubscribe();
    registration._pathData$?.complete();
    registration._pathState$?.complete();
    registration.pathDataUpdate$?.complete();

    // Remove from the per-path bucket first, then from the global register.
    registrations.splice(pathIndex, 1);
    if (!registrations.length) {
      this._pathRegisterByPath.delete(path);
    }

    const registerIndex = this._pathRegister.indexOf(registration);
    if (registerIndex !== -1) {
      // Use splice to remove the item without changing the entire
      // array reference.
      this._pathRegister.splice(registerIndex, 1);
    }
  }

  /**
   * Returns a shared observable for a (path, source) registration.
   *
   * If a registration already exists for the same pair, this increments its
   * refCount and reuses the existing stream. Otherwise, a new registration is
   * created and seeded with the current cached value/state/meta snapshot.
   *
   * @param {string} path Full Signal K path, e.g. "self.navigation.speedOverGround".
   * @param {string} source Specify path source key.
   * @returns {Observable<IPathUpdate>} Shared stream of value/state updates for
   * the requested (path, source) pair.
   *
   * @example
   * // Subscribe to server-priority (pathValue) updates.
   * const sub = dataService
   *   .subscribePath('self.navigation.speedOverGround', 'default')
   *   .subscribe(update => console.log(update.data.value, update.state));
   */
  public subscribePath(path: string, source: string): Observable<IPathUpdate> {
    const registrations = this._pathRegisterByPath.get(path);
    const matchingPaths = registrations?.find(item => item.source === source);
    if (matchingPaths) {
      matchingPaths.refCount++;
      return matchingPaths.pathDataUpdate$;
    }

    const dataPath = this._skData.get(path);
    const pathUpdate: IPathUpdate = dataPath ? this.buildPathUpdate(dataPath, source) : emptyPathUpdate();

    const newPathSubject: IPathRegistration = {
      path,
      source,
      refCount: 1,
      _pathData$: new BehaviorSubject<IPathSample>({ data: pathUpdate.data, staleness: pathUpdate.staleness, meta: pathUpdate.meta }),
      _pathState$: new BehaviorSubject<TState>(pathUpdate.state),
      pathDataUpdate$: new BehaviorSubject<IPathUpdate>(pathUpdate)
    };

    const combined$ = combineLatest([newPathSubject._pathData$, newPathSubject._pathState$]).pipe(
      map(([sample, state]) => ({ data: sample.data, state, staleness: sample.staleness, meta: sample.meta } as IPathUpdate))
    );

    newPathSubject.combinedSub = combined$.subscribe(value => newPathSubject.pathDataUpdate$.next(value));

    this._pathRegister.push(newPathSubject);
    if (registrations) {
      registrations.push(newPathSubject);
    } else {
      this._pathRegisterByPath.set(path, [newPathSubject]);
    }
    return newPathSubject.pathDataUpdate$;
  }

  /**
   * Subscribe to all child paths under a prefix (supports wildcard-style prefixes like 'self.electric.battery.*').
   *
   * @param {string} pathPrefix Path prefix to match. Use either a literal prefix (e.g. 'self.electric.battery.')
   * or a wildcard suffix (e.g. 'self.electric.battery.*'). The prefix is normalized to end with a '.'.
   * @param {string} source Signal K source to read from. Use 'default' to read the pathValue (server priority).
   * When a specific source is provided, the matching path will emit source-specific values when available.
   *
   * @returns Observable emitting the matched path and its current update payload.
   *
   * @example
   * // Receive all battery child updates under self.electric.battery
   * dataService.subscribePathTree('self.electric.battery.*')
   *   .subscribe(({ path, update }) => console.log(path, update.data.value));
   */
  public subscribePathTree(pathPrefix: string, source = 'default'): Observable<IPathUpdateWithPath> {
    return this.treeStream(pathPrefix, source, false);
  }

  /**
   * Observes every path under a prefix as one stream: the cached paths first (synchronously, on
   * subscribe), then each change of a path's value, state or metadata, as that path's update.
   * A metadata change emits the path's current value again with its new `meta`.
   *
   * @param {string} pathPrefix Prefix, e.g. 'self.propulsion.*'.
   * @param {string} source 'default' (server priority) or a source key; with a source, value
   * updates from other sources are skipped.
   * @returns {Observable<IPathUpdateWithPath>} Each matching path's update, with its full path.
   *
   * @example
   * dataService.subscribePathTreeWithMeta('self.propulsion.*')
   *   .subscribe(({ path, update }) => console.log(path, update.data.value, update.meta?.units));
   */
  public subscribePathTreeWithMeta(pathPrefix: string, source = 'default'): Observable<IPathUpdateWithPath> {
    return this.treeStream(pathPrefix, source, true);
  }

  /** The cached paths under a prefix on subscribe, then their updates (and metadata changes when `withMeta`). */
  private treeStream(pathPrefix: string, source: string, withMeta: boolean): Observable<IPathUpdateWithPath> {
    const normalizedPrefix = this.normalizePathPrefix(pathPrefix);
    return new Observable<IPathUpdateWithPath>(subscriber => {
      for (const item of this.treeSnapshot(normalizedPrefix, source)) {
        subscriber.next(item);
      }
      const sub = this.treeUpdates(normalizedPrefix, source, withMeta).subscribe(subscriber);
      return () => sub.unsubscribe();
    });
  }

  /** The cached paths under a normalized prefix, as updates. */
  private treeSnapshot(normalizedPrefix: string, source: string): IPathUpdateWithPath[] {
    const initial: IPathUpdateWithPath[] = [];
    for (const item of this._skData.values()) {
      if (!item.path.startsWith(normalizedPrefix)) continue;
      initial.push({
        path: item.path,
        update: this.buildPathUpdate(item, source)
      });
    }
    return initial;
  }

  /**
   * Future updates of the paths under a normalized prefix: value and state changes, plus
   * metadata changes when `withMeta`. With a specific source, other sources' values are skipped.
   */
  private treeUpdates(normalizedPrefix: string, source: string, withMeta: boolean): Observable<IPathUpdateWithPath> {
    const useDefault = source === 'default';
    return this._pathUpdates$.pipe(
      filter(update => update.fullPath.startsWith(normalizedPrefix)
        && (withMeta || update.kind !== 'meta')
        && (useDefault || update.kind !== 'data' || update.update?.source === source)),
      map(update => {
        const item = this._skData.get(update.fullPath);
        if (!item) return null;
        return {
          path: item.path,
          update: this.buildPathUpdate(item, source)
        } as IPathUpdateWithPath;
      }),
      filter((update): update is IPathUpdateWithPath => update !== null),
      takeUntilDestroyed(this._destroyRef)
    );
  }

  /**
   * IMPORTANT: We should always push to both pathValue and source's sourceValue. This is required
   * as per SK specifications. By default, KIP uses the source "default". This
   * means, read from the pathValue property, and not the sourceValue. In KIP's
   * path selection component, users can also choose a specific source. This will
   * force KIP to read data from the sourceValue and disregard pathValue.
   *
   * If we have multiple sources for a path and KIP's source is configured to use
   * "default", KIP will read data from pathValue. In this case, this means that
   * KIP's pathValue will be overwritten overwritten by both sources, potentially
   * cause erratic widget behaviors!
   *
   * This is, as per SK specifications, by design. Source priority must/should
   * be configured in Signal K server to prevent this. Once configured, only one
   * source will update at a time following priority settings making the pathValue
   * (KIP's "default" source setting) behave accordingly. Else, user should select
   * a specific source to read from. This feature allows configurations where multiple
   * source can collaborate to a single path based on priority. Such as if you have
   * multiple GPS, and one goes down: SK priority will switch sources, and KIP
   * (configured with "default" source) will continue reading as if nothing ever
   * happened.
  */
  private updatePathData(dataPath: IPathValueData): void {
    this._deltaUpdatesCounter++;
    const updatePath = this.setPathContext(dataPath.context, dataPath.path);
    // Find the path item in _skData or create a new one if it doesn't exist
    let pathItem = this._skData.get(updatePath);

    if (dataPath.objectRoot !== undefined) {
      // Index the leaf on its source's first value only: keeps the hot path free of it.
      if (!pathItem?.sources[dataPath.source]) {
        this.indexObjectLeaf(this.setPathContext(dataPath.context, dataPath.objectRoot), updatePath);
      }
    } else if (dataPath.value === null && this._objectLeaves.has(updatePath)) {
      // The source sent null for a whole object KIP stores as flattened leaves.
      this.nullObjectLeaves(dataPath, updatePath);
      return;
    }

    const pendingState = this._pendingPathStates.get(updatePath);
    // A timed-out value is null: take its type from the last good value.
    const typedValue = dataPath.value ?? dataPath.lastValue ?? null;
    // A timed-out value keeps its last good value: Signal K's, else what this source sent before.
    const previous = pathItem?.sources[dataPath.source];
    const lastValue = dataPath.staleSince === undefined
      ? undefined
      : dataPath.lastValue ?? previous?.sourceValue ?? previous?.sourceLastValue;

    if (!pathItem) {
      let pathType: string | undefined = typedValue === null ? undefined : typeof (typedValue);
      if (pathType === "string" && isRfc3339StringDate(typedValue as string)) {
        pathType = "Date";
      }

      pathItem = {
        path: updatePath,
        pathValue: dataPath.value,
        pathTimestamp: dataPath.timestamp,  // timestamp of the last update. Be mindful of source priorities
        defaultSource: dataPath.source,
        type: pathType,
        state: pendingState ?? States.Normal,
        staleSince: dataPath.staleSince,
        lastValue,
        sources: {
          [dataPath.source]: {
            sourceTimestamp: dataPath.timestamp,
            sourceValue: dataPath.value,
            sourceStaleSince: dataPath.staleSince,
            sourceLastValue: lastValue
          }
        }
      };

      this._skData.set(updatePath, pathItem);
      if (pendingState !== undefined) {
        this._pendingPathStates.delete(updatePath);
      }
    } else {
      // Update the existing path item
      if (pathItem.defaultSource === undefined) {
        pathItem.defaultSource = dataPath.source;
      }
      if (pathItem.type === undefined && typedValue !== null) {
        pathItem.type = typeof (typedValue);
        if (pathItem.type === "string" && isRfc3339StringDate(typedValue as string)) {
          pathItem.type = "Date";
        }
      }
      pathItem.pathValue = dataPath.value;
      pathItem.pathTimestamp = dataPath.timestamp;
      pathItem.staleSince = dataPath.staleSince;
      pathItem.lastValue = lastValue;
      pathItem.sources[dataPath.source] = {
        sourceTimestamp: dataPath.timestamp,
        sourceValue: dataPath.value,
        sourceStaleSince: dataPath.staleSince,
        sourceLastValue: lastValue,
      };
    }

    // Update path register Subjects with new data
    const pathRegisterItems = this._pathRegisterByPath.get(updatePath) ?? [];
    if (pathRegisterItems.length) {
      const pathData: IPathSample = {
        data: buildPathData(pathItem.pathValue, pathItem.pathTimestamp),
        staleness: toStaleness(pathItem.staleSince, pathItem.lastValue),
        meta: pathItem.meta ?? null
      };
      const defaultSource = pathRegisterItems.find(item => item.source === "default");
      if (defaultSource) {
        defaultSource._pathData$.next(pathData);
      }

      const thisSource = pathRegisterItems.find(item => item.source === dataPath.source);
      if (thisSource) {
        thisSource._pathData$.next(pathData);
      }
    }

    // Push full tree if data-browser or Zones component are observing
    if (this._isSkDataFullTreeActive) {
      this.upsertSkDataCache(pathItem);
      this.scheduleSkDataFullTreeEmit();
    }

    // Emit post-processed path update
    this._pathUpdates$.next({
      fullPath: updatePath,
      kind: 'data',
      update: dataPath
    });
  }

  /** Records `leafPath` as flattened out of the object at `objectPath` (both full paths). */
  private indexObjectLeaf(objectPath: string, leafPath: string): void {
    const leaves = this._objectLeaves.get(objectPath);
    if (leaves) {
      leaves.add(leafPath);
    } else {
      this._objectLeaves.set(objectPath, new Set([leafPath]));
    }
  }

  /**
   * Applies a `null` the source sent, or Signal K timed out, for a whole object to each leaf
   * flattened out of it, with the update's source, timestamp and staleness. Leaves already
   * timed out by the same declaration are skipped. No entry is created for the object path itself.
   */
  private nullObjectLeaves(dataPath: IPathValueData, objectPath: string): void {
    const objectPrefixLength = objectPath.length - dataPath.path.length;
    for (const leafPath of this._objectLeaves.get(objectPath) ?? []) {
      if (dataPath.staleSince !== undefined
        && this._skData.get(leafPath)?.sources[dataPath.source]?.sourceStaleSince === dataPath.staleSince) {
        continue;
      }
      this.updatePathData({
        ...dataPath,
        path: leafPath.slice(objectPrefixLength),
        objectRoot: dataPath.path
      });
    }
  }

  private setMeta(meta: IMeta): void {
    if (meta.path.startsWith("notifications.")) {
      this._skNotificationMeta$.next(meta);
    } else {
      const metaPath = this.setPathContext(meta.context, meta.path);
      const pendingState = this._pendingPathStates.get(metaPath);
      let pathObject = this._skData.get(metaPath);

      if (!pathObject) { // not in our list yet. The Meta update came before the Source update.
        pathObject = {
          path: metaPath,
          pathValue: undefined,
          pathTimestamp: undefined,
          type: typeFromUnits(meta.meta.units),
          state: pendingState ?? States.Normal,
          defaultSource: undefined,
          sources: {},
          meta: meta.meta ? cloneDeep(meta.meta) : undefined,
        };
        this._skData.set(metaPath, pathObject);
        if (pendingState !== undefined) {
          this._pendingPathStates.delete(metaPath);
        }
        if (this._isSkDataFullTreeActive) {
          this.upsertSkDataCache(pathObject);
          this.scheduleSkDataFullTreeEmit();
        }
      } else {
        if (pathObject.type === 'object' && meta.meta.units) {
          pathObject.type = typeFromUnits(meta.meta.units);
        }
        // IMPORTANT: Avoid in-place mutation of the meta object. Consumers using Angular
        // signals depend on reference changes to trigger recomputation.
        const merged = merge({}, pathObject.meta, meta.meta);
        // Signal K resends metadata (sendMeta=all, reconnects): only a real change is news.
        if (isEqual(merged, pathObject.meta)) {
          return;
        }
        pathObject.meta = merged;
      }

      if (!pathObject) {
        return;
      }

      const entries = this._pathRegisterByPath.get(metaPath);
      if (entries?.length) {
        const meta = pathObject.meta ?? null;
        for (const entry of entries) {
          // Same value and staleness, new metadata: `pathObject.meta` is a new object on each change.
          entry._pathData$.next({ ...entry._pathData$.value, meta });
        }
      }

      // Event for path-tree subscribers: subscribePathTreeWithMeta emits the path's update again.
      this._pathUpdates$.next({ fullPath: metaPath, kind: 'meta' });

      // If full meta tree is active, push the full tree
      if (this._isSkMetaFullTreeActive) {
        this._dataServiceMetaByPath.set(metaPath, { path: metaPath, meta: pathObject.meta });
        this._dataServiceMeta = Array.from(this._dataServiceMetaByPath.values());
        this._dataServiceMetaSubject$.next(this._dataServiceMeta);
      }
    }
  }

  public startSkMetaFullTree(): Observable<IPathMetaData[]> {
    this._isSkMetaFullTreeActive = true;

    this._dataServiceMetaByPath.clear();
    for (const item of this.getSkDataArray()) {
      if (item.meta !== undefined && item.path.startsWith('self.')) {
        this._dataServiceMetaByPath.set(item.path, { path: item.path, meta: item.meta });
      }
    }
    this._dataServiceMeta = Array.from(this._dataServiceMetaByPath.values());

    this._dataServiceMetaSubject$.next(this._dataServiceMeta);
    return this._dataServiceMetaSubject$;
  }

  public stopSkMetaFullTree(): void {
    this._isSkMetaFullTreeActive = false;
    this._dataServiceMetaSubject$.next([]);
    this._dataServiceMeta = [];
    this._dataServiceMetaByPath.clear();
  }

  public startSkDataFullTree(): Observable<ISkPathData[]> {
    this._isSkDataFullTreeActive = true;
    this.refreshSkDataCache();
    this.emitSkDataFullTree();
    return this._skDataSubject$;
  }

  private getSkDataArray(): ISkPathData[] {
    return this._isSkDataFullTreeActive ? this._skDataArrayCache : Array.from(this._skData.values());
  }

  /**
   * Returns a stream of post-processed Signal K path updates.
   * Each event includes a normalized fullPath and, for 'data' events, the raw delta update payload.
   * 'meta' events (metadata set or changed) carry no payload: consumers of values should skip them.
   */
  public observePathUpdates(): Observable<IPathUpdateEvent> {
    return this._pathUpdates$.asObservable();
  }

  public stopSkDataFullTree(): void {
    this._isSkDataFullTreeActive = false;
    if (this._skDataEmitTimer) {
      clearTimeout(this._skDataEmitTimer);
      this._skDataEmitTimer = null;
    }
    this._skDataArrayCache = [];
    this._skDataIndexByPath.clear();
  }

  private scheduleSkDataFullTreeEmit(): void {
    if (!this._isSkDataFullTreeActive || this._skDataEmitTimer) {
      return;
    }

    this._skDataEmitTimer = setTimeout(() => {
      this._skDataEmitTimer = null;
      this.emitSkDataFullTree();
    }, this._skDataEmitIntervalMs);
  }

  private emitSkDataFullTree(): void {
    if (!this._isSkDataFullTreeActive) {
      return;
    }

    this._skDataSubject$.next(this._skDataArrayCache);
  }

  private refreshSkDataCache(): void {
    this._skDataArrayCache = Array.from(this._skData.values());
    this._skDataIndexByPath.clear();
    this._skDataArrayCache.forEach((item, index) => this._skDataIndexByPath.set(item.path, index));
  }

  private upsertSkDataCache(pathItem: ISkPathData): void {
    const index = this._skDataIndexByPath.get(pathItem.path);
    if (index === undefined) {
      this._skDataIndexByPath.set(pathItem.path, this._skDataArrayCache.length);
      this._skDataArrayCache.push(pathItem);
    } else {
      this._skDataArrayCache[index] = pathItem;
    }
  }

  private setSelfUrn(value: string) {
    if (value !== "" && value !== null) {
      console.debug('[Signal K Data Service] Setting self to: ' + value);
      this._selfUrn = value;
    } else {
      console.error('[Signal K Data Service] Invalid self URN: ' + value);
    }
  }

  private setPathContext(context: string, path: string): string {
    const finalPath = context !== this._selfUrn ? `${context}.${path}` : `${SELFROOTDEF}.${path}`;
    return finalPath;
  }

  /**
   * Normalizes a prefix to a canonical dot-terminated form for fast startsWith checks.
   * Accepts wildcard forms like 'self.electric.battery.*' or 'self.electric.battery*'.
   */
  private normalizePathPrefix(pathPrefix: string): string {
    let normalized = pathPrefix?.trim() ?? '';
    if (normalized.endsWith('.*')) {
      normalized = normalized.slice(0, -1);
    } else if (normalized.endsWith(':*')) {
      normalized = normalized.slice(0, -1);
    } else if (normalized.endsWith('*')) {
      normalized = normalized.slice(0, -1);
    }

    if (normalized && !normalized.endsWith('.') && !normalized.endsWith(':')) {
      normalized = `${normalized}.`;
    }

    return normalized;
  }

  /**
   * Builds a path update payload from cached Signal K path data.
   * @param {ISkPathData} pathItem Cached path object from _skData.
   * @param {string} source Source to read from ('default' uses pathValue).
   */
  private buildPathUpdate(pathItem: ISkPathData, source: string): IPathUpdate {
    const useDefault = source === 'default';
    const value = useDefault ? pathItem.pathValue : pathItem.sources?.[source]?.sourceValue ?? null;
    const timestamp = useDefault ? pathItem.pathTimestamp : pathItem.sources?.[source]?.sourceTimestamp ?? null;
    const staleSince = useDefault ? pathItem.staleSince : pathItem.sources?.[source]?.sourceStaleSince;
    const lastValue = useDefault ? pathItem.lastValue : pathItem.sources?.[source]?.sourceLastValue;

    return {
      data: buildPathData(value, timestamp),
      state: pathItem.state || States.Normal,
      staleness: toStaleness(staleSince, lastValue),
      meta: pathItem.meta ?? null
    };
  }

  /**
   * Returns a list of all known Signal K paths of the specified type (sting or numeric)
   * @param valueType data type: string or numeric
   * @param selfOnly if true, returns only paths the begins with "self". If false or not specified, everything known
   * @return array of Signal K path string
   */
  public getPathsByType(valueType: string, selfOnly?: boolean): string[] {
    return this.getSkDataArray()
      .filter(item => item.type === valueType && (!selfOnly || item.path.startsWith("self")))
      .map(item => item.path);
  }

  /**
   * Returns a snapshot of currently known Signal K full paths from the local cache.
   *
   * This is intended for startup/backfill consumers that need current path presence
   * without waiting for the next live delta update event.
   *
   * @param {boolean} selfOnly When true, only paths under `self.` are returned.
   * @returns {string[]} Snapshot array of known full paths.
   */
  public getCachedPaths(selfOnly = false): string[] {
    return this.getSkDataArray()
      .map(item => item.path)
      .filter(path => !selfOnly || path.startsWith('self.'));
  }

  public getPathsAndMetaByType(valueType: string, supportsPutOnly = false, hasZones = false, selfOnly = true): IPathMetaData[] {
    return this.getSkDataArray()
      .filter(item => {
        const isRuntimeType = ['string', 'number', 'boolean', 'object', 'undefined', 'function', 'symbol', 'bigint', 'Date']
          .includes(valueType);
        const typeMatches = isRuntimeType
          ? item.type === valueType
          : item.meta?.type === valueType;
        const selfMatches = !selfOnly || item.path.startsWith("self");
        const supportsPutMatches = supportsPutOnly === true ? item.meta?.supportsPut === true : true;
        const hasZonesMatches = hasZones === true
          ? Array.isArray(item.meta?.zones) && item.meta.zones.length > 0
          : true;
        return typeMatches && selfMatches && supportsPutMatches && hasZonesMatches;
      })
      .map(item => ({ path: item.path, meta: item.meta }));
  }

  public getPathObject(path: string): ISkPathData | null {
    return cloneDeep(this._skData.get(path)) || null;
  }

  public getPathUnitType(path: string): string | null {
    return this._skData.get(path)?.meta?.units || null;
  }

  public getNotificationMsgObservable(): Observable<PathValue> {
    return this._skNotificationMsg$.asObservable();
  }

  public getNotificationMetaObservable(): Observable<IMeta> {
    return this._skNotificationMeta$.asObservable();
  }

  /**
   * Fetches the metadata for a given path from the _skData array.
   *
   * @param {string} path - The path for which to fetch the metadata.
   *
   * @returns {ISkMetadata | null} The metadata object for the given path if found, otherwise null.
   */
  public getPathMeta(path: string): ISkMetadata | null {
    return this._skData.get(path)?.meta || null;
  }

  ngOnDestroy(): void {
    if (this._skDataEmitTimer) {
      clearTimeout(this._skDataEmitTimer);
      this._skDataEmitTimer = null;
    }
    this._deltaUpdatesSubject?.complete();
    this._skNotificationMsg$?.complete();
    this._skNotificationMeta$?.complete();
    this._skDataSubject$?.complete();
    this._dataServiceMetaSubject$?.complete();
    this._pathUpdates$?.complete();
    this._pathsRemoved$.complete();
  }
}
