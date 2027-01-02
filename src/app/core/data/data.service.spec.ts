import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IMeta, IPathValueData, ISkPathData } from '../interfaces/app-interfaces';
import { States } from '../interfaces/signalk-interfaces';
import { DataService, FRESH_STALENESS, IPathUpdate, IPathUpdateWithPath } from './data.service';
import { SignalKDeltaService } from '../signalk/signalk-delta.service';
import { SignalKSubscriptionService, type TSignalKSubscription } from '../signalk/signalk-subscription.service';
import { signal } from '@angular/core';

describe('DataService', () => {
  let service: DataService;

  let dataPathUpdates$: Subject<IPathValueData>;
  let metadataUpdates$: Subject<IMeta>;
  // Deltas arrive as JSON: plain strings where server-api types brand them (Path, Timestamp…).
  let notificationUpdates$: Subject<{ context: string; path: string; value: unknown }>;

  const subscription = signal<TSignalKSubscription>('all');

  beforeEach(() => {
    subscription.set('all');
    dataPathUpdates$ = new Subject<IPathValueData>();
    metadataUpdates$ = new Subject<IMeta>();
    notificationUpdates$ = new Subject<{ context: string; path: string; value: unknown }>();

    TestBed.configureTestingModule({
      providers: [
        DataService,
        {
          provide: SignalKDeltaService,
          useValue: {
            subscribeDataPathsUpdates: () => dataPathUpdates$.asObservable(),
            subscribeMetadataUpdates: () => metadataUpdates$.asObservable(),
            subscribeNotificationsUpdates: () => notificationUpdates$.asObservable(),
          },
        },
        { provide: SignalKSubscriptionService, useValue: { subscription } },
      ],
    });

    service = TestBed.inject(DataService);
    TestBed.tick();
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('unsubscribePath only tears down a shared registration once every subscriber has released it', () => {
    // Two independent consumers of the exact same (path, source) - subscribePath()
    // dedupes and shares the same underlying registration between them.
    let completedA = false;
    let completedB = false;
    service
      .subscribePath('self.navigation.speedOverGround', 'default')
      .subscribe({ next: () => { }, complete: () => (completedA = true) });
    service
      .subscribePath('self.navigation.speedOverGround', 'default')
      .subscribe({ next: () => { }, complete: () => (completedB = true) });

    service.unsubscribePath('self.navigation.speedOverGround', 'default');
    expect(completedA).toBe(false);
    expect(completedB).toBe(false);

    dataPathUpdates$.next({
      context: 'self',
      path: 'navigation.speedOverGround',
      source: 'test-source',
      timestamp: '2026-01-01T00:00:01.000Z',
      value: 6.2,
    });
    // Still live after only one of two consumers released it.
    expect(service.getPathObject('self.navigation.speedOverGround')).toBeTruthy();

    service.unsubscribePath('self.navigation.speedOverGround', 'default');
    expect(completedA).toBe(true);
    expect(completedB).toBe(true);
  });

  it('readPath gives the updates of a path, and releases it when the subscription ends', () => {
    const release = vi.spyOn(service, 'unsubscribePath');
    const values: unknown[] = [];
    const subscription = service.readPath('self.navigation.speedOverGround').subscribe(({ data }) => values.push(data.value));
    dataPathUpdates$.next({
      context: 'self', path: 'navigation.speedOverGround', source: 'test-source', timestamp: '2026-01-01T00:00:01.000Z', value: 3
    });
    expect(values.at(-1)).toBe(3);
    expect(release).not.toHaveBeenCalled();

    subscription.unsubscribe();
    expect(release).toHaveBeenCalledExactlyOnceWith('self.navigation.speedOverGround', 'default');
  });

  it('readObject gives the fields of an object value, and nothing for a path that only has paths under it', () => {
    const send = (path: string, value: number, objectRoot?: string) => dataPathUpdates$.next({
      context: 'self', path, source: 'test-source', timestamp: '2026-01-01T00:00:01.000Z', value, objectRoot
    });
    const last: Record<string, Record<string, unknown>> = {};
    for (const path of ['self.navigation.attitude', 'self.navigation']) {
      service.readObject(path).subscribe(fields => last[path] = Object.fromEntries(Object.entries(fields).map(([name, { data }]) => [name, data.value])));
    }
    send('navigation.attitude.roll', 0.1, 'navigation.attitude');
    send('navigation.attitude.pitch', 0.2, 'navigation.attitude');
    send('navigation.speedOverGround', 3);
    send('navigation.attitude.roll', 0.3, 'navigation.attitude');

    expect(last['self.navigation.attitude']).toEqual({ roll: 0.3, pitch: 0.2 });
    expect(last['self.navigation']).toEqual({});
  });

  it('unsubscribePath matches by path AND source, leaving other sources on the same path untouched', () => {
    let completedDefault = false;
    let completedOther = false;
    service
      .subscribePath('self.navigation.speedOverGround', 'default')
      .subscribe({ next: () => { }, complete: () => (completedDefault = true) });
    service
      .subscribePath('self.navigation.speedOverGround', 'gps-2')
      .subscribe({ next: () => { }, complete: () => (completedOther = true) });

    service.unsubscribePath('self.navigation.speedOverGround', 'default');

    expect(completedDefault).toBe(true);
    expect(completedOther).toBe(false);
  });

  it('applies notification state to path value updates', () => {
    let latest: IPathUpdate | undefined;

    service
      .subscribePath('self.electrical.batteries.10.capacity.stateOfCharge', 'default')
      .subscribe(update => (latest = update));

    dataPathUpdates$.next({
      context: 'self',
      path: 'electrical.batteries.10.capacity.stateOfCharge',
      source: 'test-source',
      timestamp: '2026-01-01T00:00:01.000Z',
      value: 0.47,
    });

    notificationUpdates$.next({
      context: 'self',
      path: 'notifications.electrical.batteries.10.capacity.stateOfCharge',
      value: {
        method: ['visual'],
        state: States.Warn,
        message: 'SOC warning',
        timestamp: '2026-01-01T00:00:00.000Z',
      },
    });

    expect(latest).toBeTruthy();
    expect(latest!.data.value).toBe(0.47);
    expect(latest!.state).toBe(States.Warn);
  });

  it('gives a path its normal state again once its notification is cleared (null)', () => {
    let latest: IPathUpdate | undefined;
    service.subscribePath('self.electrical.batteries.10.voltage', 'default').subscribe(update => (latest = update));
    dataPathUpdates$.next({ context: 'self', path: 'electrical.batteries.10.voltage', source: 'test-source', timestamp: '2026-01-01T00:00:01.000Z', value: 11 });

    notificationUpdates$.next({ context: 'self', path: 'notifications.electrical.batteries.10.voltage', value: { method: ['visual'], state: States.Alarm, message: 'Low voltage' } });
    expect(latest!.state).toBe(States.Alarm);
    notificationUpdates$.next({ context: 'self', path: 'notifications.electrical.batteries.10.voltage', value: null });

    expect(latest!.state).toBe(States.Normal);
  });

  it('keeps the state of our path when another vessel has a notification of the same name', () => {
    let latest: IPathUpdate | undefined;
    service.subscribePath('self.navigation.speedOverGround', 'default').subscribe(update => (latest = update));

    const theirs = { context: 'vessels.urn:mrn:imo:mmsi:123456789', path: 'notifications.navigation.speedOverGround', value: { method: ['visual'], state: States.Alarm, message: 'Too fast' } };
    notificationUpdates$.next(theirs);
    dataPathUpdates$.next({ context: 'self', path: 'navigation.speedOverGround', source: 'test-source', timestamp: '2026-01-01T00:00:01.000Z', value: 3 });
    notificationUpdates$.next(theirs);

    expect(latest!.state).toBe(States.Normal);
  });

  it('applies state when metadata is received before value and value arrives later', () => {
    notificationUpdates$.next({
      context: 'self',
      path: 'notifications.electrical.batteries.10.current',
      value: {
        method: ['visual'],
        state: States.Alert,
        message: 'Current alert',
        timestamp: '2026-01-01T00:00:00.000Z',
      },
    });

    metadataUpdates$.next({
      context: 'self',
      path: 'electrical.batteries.10.current',
      meta: {
        description: 'Battery current',
        units: 'A',
        properties: {},
      },
    });

    let latest: IPathUpdate | undefined;

    service
      .subscribePath('self.electrical.batteries.10.current', 'default')
      .subscribe(update => (latest = update));

    dataPathUpdates$.next({
      context: 'self',
      path: 'electrical.batteries.10.current',
      source: 'test-source',
      timestamp: '2026-01-01T00:00:01.000Z',
      value: 12.3,
    });

    expect(latest).toBeTruthy();
    expect(latest!.data.value).toBe(12.3);
    expect(latest!.state).toBe(States.Alert);
  });

  it('exposes the value timestamp lazily as a memoized Date', () => {
    let latest: IPathUpdate | undefined;

    service
      .subscribePath('self.navigation.speedThroughWater', 'default')
      .subscribe(update => (latest = update));

    dataPathUpdates$.next({
      context: 'self',
      path: 'navigation.speedThroughWater',
      source: 'test-source',
      timestamp: '2026-01-01T00:00:05.000Z',
      value: 3.2,
    });

    expect(latest).toBeTruthy();
    // The lazy getter returns the correct Date when a consumer reads it...
    const ts = latest!.data.timestamp;
    expect(ts).toBeInstanceOf(Date);
    expect(ts!.toISOString()).toBe('2026-01-01T00:00:05.000Z');
    // ...and is memoized: repeated reads return the same instance (no re-allocation).
    expect(latest!.data.timestamp).toBe(ts);
  });

  it('emits a metadata change as an update on subscribePathTreeWithMeta only', () => {
    dataPathUpdates$.next({
      context: 'self',
      path: 'propulsion.port.revolutions',
      source: 'test-source',
      timestamp: '2026-01-01T00:00:01.000Z',
      value: 30,
    });
    const plain: string[] = [];
    const withMeta: IPathUpdateWithPath[] = [];
    const subs = [
      service.subscribePathTree('self.propulsion.*').subscribe(u => plain.push(u.path)),
      service.subscribePathTreeWithMeta('self.propulsion.*').subscribe(u => withMeta.push(u)),
    ];
    plain.length = 0; // drop the initial snapshots
    withMeta.length = 0;

    const revMeta = { description: 'Revs', units: 'Hz', displayName: 'Main', properties: {} };
    metadataUpdates$.next({ context: 'self', path: 'propulsion.port.revolutions', meta: revMeta });
    metadataUpdates$.next({ context: 'self', path: 'electrical.batteries.1.voltage', meta: { description: 'V', units: 'V', properties: {} } });

    expect(plain).toEqual([]);
    expect(withMeta.map(u => [u.path, u.update.data.value, u.update.meta?.displayName])).toEqual([
      ['self.propulsion.port.revolutions', 30, 'Main'],
    ]);
    subs.forEach(sub => sub.unsubscribe());
  });

  it('does not emit metadata that Signal K resends unchanged', () => {
    const sogMeta = { description: 'SOG', units: 'm/s', properties: {} };
    metadataUpdates$.next({ context: 'self', path: 'navigation.speedOverGround', meta: sogMeta });
    const updates: IPathUpdate[] = [];
    const tree: string[] = [];
    service.subscribePath('self.navigation.speedOverGround', 'default').subscribe(u => updates.push(u));
    service.subscribePathTreeWithMeta('self.navigation.*').subscribe(u => tree.push(u.path));
    tree.length = 0;

    metadataUpdates$.next({ context: 'self', path: 'navigation.speedOverGround', meta: { ...sogMeta } });

    expect(updates).toHaveLength(1);
    expect(tree).toEqual([]);
  });

  it('delivers a tree\'s cached paths on subscribe, then its updates; a specific source skips the others\' values', () => {
    dataPathUpdates$.next({ context: 'self', path: 'navigation.speedOverGround', source: 'gps-1', timestamp: '2026-01-01T00:00:01.000Z', value: 5 });
    dataPathUpdates$.next({ context: 'self', path: 'environment.depth.belowTransducer', source: 'gps-1', timestamp: '2026-01-01T00:00:01.000Z', value: 9 });

    const all: [string, unknown][] = [];
    const gps1: unknown[] = [];
    service.subscribePathTree('self.navigation.*').subscribe(u => all.push([u.path, u.update.data.value]));
    service.subscribePathTree('self.navigation.*', 'gps-1').subscribe(u => gps1.push(u.update.data.value));
    expect(all).toEqual([['self.navigation.speedOverGround', 5]]);

    dataPathUpdates$.next({ context: 'self', path: 'navigation.speedOverGround', source: 'gps-2', timestamp: '2026-01-01T00:00:02.000Z', value: 6 });
    dataPathUpdates$.next({ context: 'self', path: 'navigation.speedOverGround', source: 'gps-1', timestamp: '2026-01-01T00:00:03.000Z', value: 7 });

    expect(all).toEqual([['self.navigation.speedOverGround', 5], ['self.navigation.speedOverGround', 6], ['self.navigation.speedOverGround', 7]]);
    expect(gps1).toEqual([5, 7]);
  });

  it('carries the path metadata in path updates, and emits it again when it changes', () => {
    metadataUpdates$.next({ context: 'self', path: 'navigation.speedOverGround', meta: { description: 'SOG', units: 'm/s', properties: {} } });
    dataPathUpdates$.next({
      context: 'self',
      path: 'navigation.speedOverGround',
      source: 'test-source',
      timestamp: '2026-01-01T00:00:01.000Z',
      value: 3,
    });

    const updates: IPathUpdate[] = [];
    service.subscribePath('self.navigation.speedOverGround', 'default').subscribe(u => updates.push(u));
    expect(updates.at(-1)?.meta?.units).toBe('m/s');

    metadataUpdates$.next({ context: 'self', path: 'navigation.speedOverGround', meta: { description: 'SOG', units: 'm/s', displayName: 'Speed', properties: {} } });

    const last = updates.at(-1)!;
    expect(last.data.value).toBe(3);
    expect(last.meta?.displayName).toBe('Speed');
    expect(last.meta).not.toBe(updates.at(-2)!.meta);
  });

  it('removePathsForContext removes cached path data for a context, leaving other contexts untouched', () => {
    dataPathUpdates$.next({
      context: 'self',
      path: 'navigation.speedOverGround',
      source: 'test-source',
      timestamp: '2026-01-01T00:00:01.000Z',
      value: 5.1,
    });
    dataPathUpdates$.next({
      context: 'vessels.urn:mrn:imo:mmsi:123456789',
      path: 'navigation.position',
      source: 'test-source',
      timestamp: '2026-01-01T00:00:01.000Z',
      value: { latitude: 1, longitude: 2 },
    });
    dataPathUpdates$.next({
      context: 'vessels.urn:mrn:imo:mmsi:987654321',
      path: 'navigation.position',
      source: 'test-source',
      timestamp: '2026-01-01T00:00:01.000Z',
      value: { latitude: 3, longitude: 4 },
    });

    expect(service.getCachedPaths().sort()).toEqual([
      'self.navigation.speedOverGround',
      'vessels.urn:mrn:imo:mmsi:123456789.navigation.position',
      'vessels.urn:mrn:imo:mmsi:987654321.navigation.position',
    ].sort());

    service.removePathsForContext('vessels.urn:mrn:imo:mmsi:123456789');

    expect(service.getPathObject('vessels.urn:mrn:imo:mmsi:123456789.navigation.position')).toBeNull();
    expect(service.getCachedPaths().sort()).toEqual([
      'self.navigation.speedOverGround',
      'vessels.urn:mrn:imo:mmsi:987654321.navigation.position',
    ].sort());
    expect(service.getPathObject('self.navigation.speedOverGround')).toBeTruthy();
    expect(service.getPathObject('vessels.urn:mrn:imo:mmsi:987654321.navigation.position')).toBeTruthy();
  });

  it('removePathsForContext also prunes the full-tree data and meta caches when the debug views are active', () => {
    dataPathUpdates$.next({
      context: 'self',
      path: 'navigation.speedOverGround',
      source: 'test-source',
      timestamp: '2026-01-01T00:00:01.000Z',
      value: 5.1,
    });
    dataPathUpdates$.next({
      context: 'vessels.urn:mrn:imo:mmsi:123456789',
      path: 'navigation.position',
      source: 'test-source',
      timestamp: '2026-01-01T00:00:01.000Z',
      value: { latitude: 1, longitude: 2 },
    });

    let latestTree: ISkPathData[] | undefined;
    service.startSkDataFullTree().subscribe(tree => (latestTree = tree));

    metadataUpdates$.next({
      context: 'vessels.urn:mrn:imo:mmsi:123456789',
      path: 'navigation.position',
      meta: { description: 'Vessel position', units: 'rad', properties: {} },
    });

    expect(latestTree!.map(item => item.path)).toContain('vessels.urn:mrn:imo:mmsi:123456789.navigation.position');

    service.removePathsForContext('vessels.urn:mrn:imo:mmsi:123456789');
    // startSkDataFullTree() re-synced the cache and emitted immediately above;
    // the eviction's own emit is debounced, so re-open to check synchronously.
    service.startSkDataFullTree().subscribe(tree => (latestTree = tree));

    expect(latestTree!.map(item => item.path)).not.toContain('vessels.urn:mrn:imo:mmsi:123456789.navigation.position');
    expect(latestTree!.map(item => item.path)).toContain('self.navigation.speedOverGround');
  });

  it('lists the paths that sent a value, not one known by its metadata alone or that only sent nulls', () => {
    metadataUpdates$.next({ context: 'self', path: 'environment.depth.belowKeel', meta: { description: 'Depth', units: 'm', properties: {} } });
    expect(service.getPathsAndMetaByType('number')).toEqual([]);
    expect(service.hasData('self.environment.depth.belowKeel')).toBe(false);

    const send = (value: number | null) =>
      dataPathUpdates$.next({ context: 'self', path: 'environment.depth.belowKeel', source: 'test-source', timestamp: '2026-01-01T00:00:01.000Z', value });
    send(null);
    expect(service.getPathsAndMetaByType('number')).toEqual([]);
    send(5);
    send(null); // no reading for a moment
    expect(service.getPathsAndMetaByType('number').map(({ path }) => path)).toEqual(['self.environment.depth.belowKeel']);
    expect(service.hasData('self.environment.depth.belowKeel')).toBe(true);
    expect(service.hasValueNow('self.environment.depth.belowKeel')).toBe(false);
    send(6);
    expect(service.hasValueNow('self.environment.depth.belowKeel')).toBe(true);
  });

  it('removePathsForContext while full-tree is inactive is reflected after startSkDataFullTree rebuild', () => {
    dataPathUpdates$.next({
      context: 'self',
      path: 'navigation.speedOverGround',
      source: 'test-source',
      timestamp: '2026-01-01T00:00:01.000Z',
      value: 5.1,
    });
    dataPathUpdates$.next({
      context: 'vessels.urn:mrn:imo:mmsi:123456789',
      path: 'navigation.position',
      source: 'test-source',
      timestamp: '2026-01-01T00:00:01.000Z',
      value: { latitude: 1, longitude: 2 },
    });

    // startSkDataFullTree() has not been called yet, so the full-tree cache is inactive.
    service.removePathsForContext('vessels.urn:mrn:imo:mmsi:123456789');

    let latestTree: ISkPathData[] | undefined;
    service.startSkDataFullTree().subscribe(tree => (latestTree = tree));

    expect(latestTree!.map(item => item.path)).toContain('self.navigation.speedOverGround');
    expect(latestTree!.map(item => item.path)).not.toContain('vessels.urn:mrn:imo:mmsi:123456789.navigation.position');
  });

  it('D19 drops every context but this vessel\'s once remote sources are turned off, and says which paths went', () => {
    for (const context of ['self', 'vessels.urn:mrn:imo:mmsi:123456789', 'atons.urn:mrn:imo:mmsi:987654321']) {
      dataPathUpdates$.next({ context, path: 'navigation.position', source: 'test-source', timestamp: '2026-01-01T00:00:01.000Z', value: { latitude: 1, longitude: 2 } });
    }
    let removed: readonly string[] = [];
    service.pathsRemoved$.subscribe(paths => removed = paths);
    let shown: unknown;
    service.subscribePath('vessels.urn:mrn:imo:mmsi:123456789.navigation.position', 'default').subscribe(update => shown = update.data.value);
    expect(shown).toEqual({ latitude: 1, longitude: 2 });

    subscription.set('self');
    TestBed.tick();

    expect(service.getCachedPaths()).toEqual(['self.navigation.position']);
    expect([...removed].sort()).toEqual(['atons.urn:mrn:imo:mmsi:987654321.navigation.position', 'vessels.urn:mrn:imo:mmsi:123456789.navigation.position']);
    // A widget on a remote path shows no value: nothing will update it any more.
    expect(shown).toBeNull();
  });

  it('removePathsForContext is a no-op for the self context, so a future caller can never wipe the boat\'s own instrument data', () => {
    dataPathUpdates$.next({
      context: 'self',
      path: 'navigation.speedOverGround',
      source: 'test-source',
      timestamp: '2026-01-01T00:00:01.000Z',
      value: 5.1,
    });

    service.removePathsForContext('self');

    expect(service.getPathObject('self.navigation.speedOverGround')).toBeTruthy();
    expect(service.getCachedPaths()).toContain('self.navigation.speedOverGround');
  });

  describe('Signal K stale data', () => {
    const DECLARED_AT = '2026-03-28T10:01:15.000Z';
    const LAST_READING_AT = '2026-03-28T10:00:00.000Z';

    const reading = (path: string, value: unknown, extra: Partial<IPathValueData> = {}): IPathValueData => ({
      context: 'self',
      path,
      source: 'n2k.1',
      timestamp: LAST_READING_AT,
      value,
      ...extra,
    });

    const timedOut = (path: string, lastValue: unknown, extra: Partial<IPathValueData> = {}): IPathValueData =>
      reading(path, null, { staleSince: DECLARED_AT, lastValue, ...extra });

    const latest = (path: string, source = 'default'): IPathUpdate => {
      let update: IPathUpdate | undefined;
      service.subscribePath(path, source).subscribe(u => (update = u)).unsubscribe();
      return update!;
    };

    it('reports a timed-out value as stale, null, with the last good reading timestamp', () => {
      const updates: IPathUpdate[] = [];
      service.subscribePath('self.navigation.speedOverGround', 'default').subscribe(u => updates.push(u));

      dataPathUpdates$.next(reading('navigation.speedOverGround', 5.5));
      dataPathUpdates$.next(timedOut('navigation.speedOverGround', 5.5));

      const stale = updates.at(-1)!;
      expect(stale.data.value).toBeNull();
      expect(stale.data.timestamp).toEqual(new Date(LAST_READING_AT));
      expect(stale.staleness).toEqual({ stale: true, since: new Date(DECLARED_AT), lastValue: 5.5 });
    });

    it('keeps the value the source sent before when Signal K gives no last value', () => {
      dataPathUpdates$.next(reading('navigation.speedOverGround', 5.5));
      dataPathUpdates$.next(timedOut('navigation.speedOverGround', undefined));

      expect(latest('self.navigation.speedOverGround').staleness.lastValue).toBe(5.5);
      expect(latest('self.navigation.speedOverGround', 'n2k.1').staleness.lastValue).toBe(5.5);
    });

    it('tells a null the source sent from a stale null', () => {
      dataPathUpdates$.next(reading('environment.depth.belowTransducer', null));

      const update = latest('self.environment.depth.belowTransducer');
      expect(update.data.value).toBeNull();
      expect(update.staleness).toBe(FRESH_STALENESS);
    });

    it('recovers on the next normal reading', () => {
      dataPathUpdates$.next(timedOut('navigation.speedOverGround', 5.5));
      dataPathUpdates$.next(reading('navigation.speedOverGround', 6.1));

      const update = latest('self.navigation.speedOverGround');
      expect(update.data.value).toBe(6.1);
      expect(update.staleness).toBe(FRESH_STALENESS);
    });

    it('gives a late subscriber, a source read and a tree read the same staleness', () => {
      dataPathUpdates$.next(timedOut('navigation.speedOverGround', 5.5));

      const tree: IPathUpdateWithPath[] = [];
      service.subscribePathTree('self.navigation.*').subscribe(item => tree.push(item));

      expect(latest('self.navigation.speedOverGround').staleness.stale).toBe(true);
      expect(latest('self.navigation.speedOverGround', 'n2k.1').staleness.stale).toBe(true);
      expect(tree[0].update.staleness.stale).toBe(true);
    });

    it('types a path that arrives already stale from its last good value', () => {
      dataPathUpdates$.next(timedOut('navigation.speedOverGround', 5.5));

      expect(service.getPathObject('self.navigation.speedOverGround')?.type).toBe('number');
    });

    it('times out every leaf KIP holds for an object, also those the last reading lacked', () => {
      const root = 'navigation.position';
      dataPathUpdates$.next(reading(`${root}.latitude`, 45.1, { objectRoot: root }));
      dataPathUpdates$.next(reading(`${root}.altitude`, 12, { objectRoot: root }));

      // As the delta service emits it: the last reading's leaves, then the object path.
      dataPathUpdates$.next(timedOut(`${root}.latitude`, 45.1, { objectRoot: root }));
      dataPathUpdates$.next(timedOut(root, undefined));

      expect(latest('self.navigation.position.latitude').staleness.stale).toBe(true);
      expect(latest('self.navigation.position.altitude').staleness.stale).toBe(true);
      expect(latest('self.navigation.position.altitude').data.value).toBeNull();
      expect(service.getCachedPaths()).not.toContain('self.navigation.position');
    });

    it('applies a null the source sent for a whole object to the leaves flattened out of it', () => {
      const root = 'navigation.position';
      dataPathUpdates$.next(reading(`${root}.latitude`, 45.1, { objectRoot: root }));
      dataPathUpdates$.next(reading(`${root}.longitude`, -73.2, { objectRoot: root }));

      dataPathUpdates$.next(reading(root, null));

      expect(latest('self.navigation.position.latitude').data.value).toBeNull();
      expect(latest('self.navigation.position.longitude').data.value).toBeNull();
      expect(service.getCachedPaths()).not.toContain('self.navigation.position');
    });
  });
});
