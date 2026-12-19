import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';
import { IMeta, IPathMetaData, IPathValueData, ISkPathData } from '../interfaces/app-interfaces';
import { ISignalKDataValueUpdate, States } from '../interfaces/signalk-interfaces';
import { DataService, FRESH_STALENESS, IPathUpdate, IPathUpdateWithPath } from './data.service';
import { SignalKDeltaService } from './signalk-delta.service';

describe('DataService', () => {
  let service: DataService;

  let dataPathUpdates$: Subject<IPathValueData>;
  let metadataUpdates$: Subject<IMeta>;
  let notificationUpdates$: Subject<ISignalKDataValueUpdate>;
  let selfUpdates$: Subject<string>;

  beforeEach(() => {
    dataPathUpdates$ = new Subject<IPathValueData>();
    metadataUpdates$ = new Subject<IMeta>();
    notificationUpdates$ = new Subject<ISignalKDataValueUpdate>();
    selfUpdates$ = new Subject<string>();

    TestBed.configureTestingModule({
      providers: [
        DataService,
        {
          provide: SignalKDeltaService,
          useValue: {
            subscribeDataPathsUpdates: () => dataPathUpdates$.asObservable(),
            subscribeMetadataUpdates: () => metadataUpdates$.asObservable(),
            subscribeNotificationsUpdates: () => notificationUpdates$.asObservable(),
            subscribeSelfUpdates: () => selfUpdates$.asObservable(),
          },
        },
      ],
    });

    service = TestBed.inject(DataService);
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

  it('applies state when metadata is received before value and value arrives later', () => {
    notificationUpdates$.next({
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

  it('emits a metadata change on meta$ and as an update on subscribePathTreeWithMeta, not on live$', () => {
    dataPathUpdates$.next({
      context: 'self',
      path: 'propulsion.port.revolutions',
      source: 'test-source',
      timestamp: '2026-01-01T00:00:01.000Z',
      value: 30,
    });
    const tree = service.subscribePathTreeWithInitial('self.propulsion.*');
    const live: string[] = [];
    const meta: string[] = [];
    const withMeta: IPathUpdateWithPath[] = [];
    const subs = [
      tree.live$.subscribe(u => live.push(u.path)),
      tree.meta$.subscribe(path => meta.push(path)),
      service.subscribePathTreeWithMeta('self.propulsion.*').subscribe(u => withMeta.push(u)),
    ];
    withMeta.length = 0; // drop the initial snapshot

    const revMeta = { description: 'Revs', units: 'Hz', displayName: 'Main', properties: {} };
    metadataUpdates$.next({ context: 'self', path: 'propulsion.port.revolutions', meta: revMeta });
    metadataUpdates$.next({ context: 'self', path: 'electrical.batteries.1.voltage', meta: { description: 'V', units: 'V', properties: {} } });

    expect(meta).toEqual(['self.propulsion.port.revolutions']);
    expect(live).toEqual([]);
    expect(withMeta.map(u => [u.path, u.update.data.value, u.update.meta?.displayName])).toEqual([
      ['self.propulsion.port.revolutions', 30, 'Main'],
    ]);
    subs.forEach(sub => sub.unsubscribe());
  });

  it('does not emit metadata that Signal K resends unchanged', () => {
    const sogMeta = { description: 'SOG', units: 'm/s', properties: {} };
    metadataUpdates$.next({ context: 'self', path: 'navigation.speedOverGround', meta: sogMeta });
    const updates: IPathUpdate[] = [];
    const metaPaths: string[] = [];
    service.subscribePath('self.navigation.speedOverGround', 'default').subscribe(u => updates.push(u));
    service.subscribePathTreeWithInitial('self.navigation.*').meta$.subscribe(path => metaPaths.push(path));

    metadataUpdates$.next({ context: 'self', path: 'navigation.speedOverGround', meta: { ...sogMeta } });

    expect(updates).toHaveLength(1);
    expect(metaPaths).toEqual([]);
  });

  it('skips other sources\' values on a tree read from a specific source', () => {
    const live: unknown[] = [];
    service.subscribePathTreeWithInitial('self.navigation.*', 'gps-1').live$.subscribe(u => live.push(u.update.data.value));

    dataPathUpdates$.next({ context: 'self', path: 'navigation.speedOverGround', source: 'gps-1', timestamp: '2026-01-01T00:00:01.000Z', value: 5 });
    dataPathUpdates$.next({ context: 'self', path: 'navigation.speedOverGround', source: 'gps-2', timestamp: '2026-01-01T00:00:02.000Z', value: 9 });

    expect(live).toEqual([5]);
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

  it('emits equivalent sequences for subscribePathTree and subscribePathTreeWithInitial', () => {
    dataPathUpdates$.next({
      context: 'self',
      path: 'electrical.batteries.10.voltage',
      source: 'test-source',
      timestamp: '2026-01-01T00:00:01.000Z',
      value: 12.5,
    });
    dataPathUpdates$.next({
      context: 'self',
      path: 'electrical.batteries.11.voltage',
      source: 'test-source',
      timestamp: '2026-01-01T00:00:02.000Z',
      value: 12.7,
    });
    dataPathUpdates$.next({
      context: 'self',
      path: 'electrical.solar.1.voltage',
      source: 'test-source',
      timestamp: '2026-01-01T00:00:03.000Z',
      value: 24.1,
    });

    const treeWithInitial = service.subscribePathTreeWithInitial('self.electrical.batteries.*');
    const treeInitial = treeWithInitial.initial;

    const fromTreeInitial: IPathUpdateWithPath[] = [];
    const fromTreeLive: IPathUpdateWithPath[] = [];
    let seen = 0;
    const subA = service.subscribePathTree('self.electrical.batteries.*').subscribe(update => {
      if (seen < treeInitial.length) {
        fromTreeInitial.push(update);
        seen++;
      } else {
        fromTreeLive.push(update);
      }
    });

    const fromInitialApiLive: IPathUpdateWithPath[] = [];
    const subB = treeWithInitial.live$.subscribe(update => {
      fromInitialApiLive.push(update);
    });

    expect(fromTreeInitial.length).toBe(treeInitial.length);
    expect(fromTreeInitial.map(item => item.path)).toEqual(treeInitial.map(item => item.path));
    expect(fromTreeInitial.map(item => item.update.data.value)).toEqual(treeInitial.map(item => item.update.data.value));

    dataPathUpdates$.next({
      context: 'self',
      path: 'electrical.batteries.12.voltage',
      source: 'test-source',
      timestamp: '2026-01-01T00:00:04.000Z',
      value: 12.9,
    });

    expect(fromTreeLive.length).toBe(1);
    expect(fromInitialApiLive.length).toBe(1);
    expect(fromTreeLive[0].path).toBe('self.electrical.batteries.12.voltage');
    expect(fromInitialApiLive[0].path).toBe('self.electrical.batteries.12.voltage');
    expect(fromTreeLive[0].update.data.value).toBe(12.9);
    expect(fromInitialApiLive[0].update.data.value).toBe(12.9);

    subA.unsubscribe();
    subB.unsubscribe();
  });

  it('emits equivalent sequences for source-specific reads', () => {
    dataPathUpdates$.next({
      context: 'self',
      path: 'electrical.batteries.10.voltage',
      source: 'test-source',
      timestamp: '2026-01-01T00:00:01.000Z',
      value: 12.5,
    });
    dataPathUpdates$.next({
      context: 'self',
      path: 'electrical.batteries.11.voltage',
      source: 'other-source',
      timestamp: '2026-01-01T00:00:02.000Z',
      value: 99.1,
    });

    const treeWithInitial = service.subscribePathTreeWithInitial('self.electrical.batteries.*', 'test-source');
    const treeInitial = treeWithInitial.initial;

    const fromTreeInitial: IPathUpdateWithPath[] = [];
    const fromTreeLive: IPathUpdateWithPath[] = [];
    let seen = 0;
    const subA = service.subscribePathTree('self.electrical.batteries.*', 'test-source').subscribe(update => {
      if (seen < treeInitial.length) {
        fromTreeInitial.push(update);
        seen++;
      } else {
        fromTreeLive.push(update);
      }
    });

    const fromInitialApiLive: IPathUpdateWithPath[] = [];
    const subB = treeWithInitial.live$.subscribe(update => {
      fromInitialApiLive.push(update);
    });

    expect(fromTreeInitial.length).toBe(treeInitial.length);
    expect(fromTreeInitial.map(item => item.path)).toEqual(treeInitial.map(item => item.path));
    expect(fromTreeInitial.map(item => item.update.data.value)).toEqual(treeInitial.map(item => item.update.data.value));

    dataPathUpdates$.next({
      context: 'self',
      path: 'electrical.batteries.10.voltage',
      source: 'other-source',
      timestamp: '2026-01-01T00:00:03.000Z',
      value: 77.7,
    });
    dataPathUpdates$.next({
      context: 'self',
      path: 'electrical.batteries.12.voltage',
      source: 'test-source',
      timestamp: '2026-01-01T00:00:04.000Z',
      value: 12.9,
    });

    // The other source's value is skipped: only test-source's update arrives.
    expect(fromTreeLive.map(item => item.update.data.value)).toEqual([12.9]);
    expect(fromInitialApiLive.length).toBe(1);
    expect(fromTreeLive.map(item => item.path)).toEqual(fromInitialApiLive.map(item => item.path));
    expect(fromTreeLive.map(item => item.update.data.value)).toEqual(fromInitialApiLive.map(item => item.update.data.value));

    subA.unsubscribe();
    subB.unsubscribe();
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

    let latestMeta: IPathMetaData[] | undefined;
    service.startSkMetaFullTree().subscribe(meta => (latestMeta = meta));
    metadataUpdates$.next({
      context: 'vessels.urn:mrn:imo:mmsi:123456789',
      path: 'navigation.position',
      meta: { description: 'Vessel position', units: 'rad', properties: {} },
    });

    expect(latestTree!.map(item => item.path)).toContain('vessels.urn:mrn:imo:mmsi:123456789.navigation.position');
    expect(latestMeta!.map(item => item.path)).toContain('vessels.urn:mrn:imo:mmsi:123456789.navigation.position');

    service.removePathsForContext('vessels.urn:mrn:imo:mmsi:123456789');
    // startSkDataFullTree() re-synced the cache and emitted immediately above;
    // the eviction's own emit is debounced, so re-open to check synchronously.
    service.startSkDataFullTree().subscribe(tree => (latestTree = tree));

    expect(latestTree!.map(item => item.path)).not.toContain('vessels.urn:mrn:imo:mmsi:123456789.navigation.position');
    expect(latestTree!.map(item => item.path)).toContain('self.navigation.speedOverGround');
    expect(latestMeta!.map(item => item.path)).not.toContain('vessels.urn:mrn:imo:mmsi:123456789.navigation.position');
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
      expect(stale.staleness).toEqual({ stale: true, since: new Date(DECLARED_AT) });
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

      expect(service.getPathsByType('number')).toContain('self.navigation.speedOverGround');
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
