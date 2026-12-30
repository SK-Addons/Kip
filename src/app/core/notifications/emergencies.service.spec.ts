import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BehaviorSubject, Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AisProcessingService, type AisTrack, type OwnShipState } from '../data/ais-processing.service';
import { DataService, FRESH_STALENESS } from '../data/data.service';
import { SignalKDeltaService } from '../signalk/signalk-delta.service';
import { fakeNotification, type FakeNotification } from '../../../test-helpers/notification.test-helper';
import { EmergenciesService } from './emergencies.service';
import { NotificationsService, type INotification } from './notifications.service';

const SINCE = '2026-01-01T00:10:00.000Z';
const HERON = 'vessels.urn:mrn:imo:mmsi:316000002';
const STAR = 'vessels.urn:mrn:imo:mmsi:316000001';
const BEACON = 'vessels.urn:mrn:imo:mmsi:972123456';
const at = (latitude: number, longitude = -73) => ({ latitude, longitude });

describe('EmergenciesService', () => {
  const shown = signal<INotification[]>([]);
  /** The settings do not disable the emergencies. */
  const enabled = signal(true);
  const targets = signal<AisTrack[]>([]);
  const ownShip = signal<OwnShipState>({});
  let paths: Record<string, BehaviorSubject<unknown>>;
  let messages: Subject<void>;
  let service: EmergenciesService;

  const update = (value: unknown, time = SINCE, stale = false) =>
    ({ data: { value, timestamp: new Date(time) }, state: 'normal', meta: null, staleness: stale ? { stale: true, since: new Date(), lastValue: value } : FRESH_STALENESS });
  const readPath = vi.fn((path: string) => paths[path] ??= new BehaviorSubject<unknown>(update(null)));
  const receive = (path: string, value: unknown, time?: string, stale?: boolean) => {
    readPath(path).next(update(value, time, stale));
    // The sensors are read a few times a second.
    vi.advanceTimersByTime(250);
    TestBed.tick();
  };
  const raise = (...changes: FakeNotification[]) => {
    shown.set(changes.map(change => fakeNotification({ since: SINCE, ...change, value: { state: 'emergency', ...change.value } })));
    TestBed.tick();
  };
  const target = (context: string, position: object, time = SINCE) => {
    targets.set([{ context, id: context, type: 'vessel', ais: {}, position, lastPositionAt: Date.parse(time), lastUpdateAt: 0 } as AisTrack]);
    TestBed.tick();
  };
  const first = () => service.emergencies()[0];

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    paths = {};
    readPath.mockClear();
    shown.set([]);
    enabled.set(true);
    targets.set([]);
    ownShip.set({ position: at(45), headingTrue: 0, courseOverGroundTrue: Math.PI, speedOverGround: 3 });
    TestBed.overrideProvider(NotificationsService, { useValue: { receivedEmergencies: shown, shown: computed(() => enabled() ? shown() : []) } });
    TestBed.overrideProvider(AisProcessingService, { useValue: { targets, ownShip } });
    messages = new Subject<void>();
    TestBed.overrideProvider(SignalKDeltaService, { useValue: { subscribeNotificationsUpdates: () => messages } });
    TestBed.overrideProvider(DataService, { useValue: { readPath } });
    service = TestBed.inject(EmergenciesService);
    TestBed.tick();
  });

  afterEach(() => vi.useRealTimers());

  it('reads the live data only while there is an emergency', () => {
    shown.set([fakeNotification()]);
    TestBed.tick();
    expect(service.emergencies()).toEqual([]);
    expect(readPath).not.toHaveBeenCalled();

    raise({ path: 'notifications.fire' });
    expect(readPath).toHaveBeenCalledWith('self.navigation.attitude.roll');
  });

  it('gives our boat its live position and identity, without a way to itself', () => {
    raise({ path: 'notifications.fire' });
    receive('self.name', 'Kestrel');
    receive('self.mmsi', '316000000');
    receive('self.design.length.overall', 12);
    expect(first()).toMatchObject({
      type: 'fire', source: 'own', position: at(45), lastKnown: false, bearing: null, distance: null, turn: null, eta: null,
      vessel: { name: 'Kestrel', mmsi: '316000000', length: 12, callsign: null }
    });
    ownShip.set({ position: at(45), positionStale: true });
    expect(first().position).toBeNull();
  });

  it('follows another vessel, and gives the way to it', () => {
    raise({ context: HERON, path: 'notifications.sinking' });
    expect(first()).toMatchObject({ source: 'vessel', position: null, bearing: null });
    target(HERON, at(46));
    expect(first()).toMatchObject({ position: at(46), bearing: expect.closeTo(0) });
    target(HERON, at(44));
    expect(first()).toMatchObject({ position: at(44), bearing: expect.closeTo(180), turn: -180 });
  });

  it('follows a beacon, raised for itself or for our boat', () => {
    target(BEACON, at(45, -72));
    raise({ context: BEACON, path: 'notifications.mob' }, { path: 'notifications.mob.972123456' });
    for (const emergency of service.emergencies()) {
      expect(emergency).toMatchObject({ source: 'beacon', type: 'mob', lastKnown: false, position: at(45, -72), vessel: { mmsi: '972123456' } });
    }
    target(BEACON, at(45, -71), '2026-01-01T00:50:00.000Z');
    expect(first().position).toEqual(at(45, -71));
  });

  it('gives the time of the position of a vessel or a beacon, and says that it is the last known once it went silent', () => {
    const heardAt = '2026-01-01T00:30:00.000Z';
    const setStatus = (status: 'lost' | 'confirmed') => {
      targets.update(([track]) => [{ ...track, ais: { status } }]);
      TestBed.tick();
    };
    raise({ context: HERON, path: 'notifications.sinking' });
    target(HERON, at(46), heardAt);
    expect(first()).toMatchObject({ lastKnown: false, positionAt: Date.parse(heardAt) });
    setStatus('lost');
    expect(first()).toMatchObject({ lastKnown: true, positionAt: Date.parse(heardAt), position: at(46), bearing: expect.closeTo(0) });
    setStatus('confirmed');
    expect(first()).toMatchObject({ lastKnown: false, positionAt: Date.parse(heardAt) });

    raise({ path: 'notifications.mob.972123456' });
    target(BEACON, at(44), heardAt);
    setStatus('lost');
    expect(first()).toMatchObject({ source: 'beacon', lastKnown: true, positionAt: Date.parse(heardAt), position: at(44) });
  });

  describe('a vessel that lost someone', () => {
    it('keeps where it was at the call: its later positions change nothing', () => {
      raise({ context: HERON, path: 'notifications.mob' });
      target(HERON, at(46));
      target(HERON, at(47), '2026-01-01T00:10:20.000Z');
      targets.update(([track]) => [{ ...track, ais: { status: 'lost' } }]);
      expect(first()).toMatchObject({ lastKnown: true, positionAt: null, position: at(46), bearing: expect.closeTo(0) });
    });

    it('has no position when none dates from the call, as after KIP reloads', () => {
      raise({ context: HERON, path: 'notifications.mob' });
      target(HERON, at(46), '2026-01-01T00:40:00.000Z');
      expect(first()).toMatchObject({ lastKnown: true, position: null, bearing: null, distance: null, turn: null, eta: null });
    });

    it('takes the position of a new call on the same path', () => {
      raise({ context: HERON, path: 'notifications.mob' });
      target(HERON, at(46));
      const later = '2026-01-01T02:00:00.000Z';
      raise({ context: HERON, path: 'notifications.mob', since: later });
      expect(first().position).toBeNull();
      target(HERON, at(47), later);
      expect(first().position).toEqual(at(47));
    });

    it('takes the position nearest to the call in time', () => {
      raise({ context: HERON, path: 'notifications.mob' });
      target(HERON, at(46), '2026-01-01T00:09:10.000Z');
      target(HERON, at(47));
      target(HERON, at(48), '2026-01-01T00:10:20.000Z');
      expect(first().position).toEqual(at(47));
    });

    it('takes a position that comes late, up to two minutes after the call', () => {
      const clock = vi.spyOn(performance, 'now').mockReturnValue(1_000);
      raise({ context: HERON, path: 'notifications.mob' }, { context: STAR, path: 'notifications.mob' });
      clock.mockReturnValue(91_000);
      target(HERON, at(46));
      expect(first().position).toEqual(at(46));
      clock.mockReturnValue(122_000);
      target(STAR, at(47));
      expect(service.emergencies()[1].position).toBeNull();
      clock.mockRestore();
    });

    it('has no position when KIP cannot know when the call came', () => {
      target(HERON, at(46));
      raise({ context: HERON, path: 'notifications.mob', live: false });
      expect(first().position).toBeNull();
      raise({ context: HERON, path: 'notifications.mob', live: false, value: { createdAt: SINCE as never } });
      expect(first().position).toEqual(at(46));
    });

    it('keeps the position as the message arrives, without waiting for an effect', () => {
      target(HERON, at(46));
      shown.set([fakeNotification({ context: HERON, path: 'notifications.mob', since: SINCE, value: { state: 'emergency' } })]);
      messages.next();
      targets.set([{ ...targets()[0], position: at(47), lastPositionAt: Date.parse('2026-01-01T01:00:00.000Z') }]);
      expect(first().position).toEqual(at(46));
    });

    it('keeps the place of a call that came while the emergencies were disabled', () => {
      enabled.set(false);
      raise({ path: 'notifications.mob' });
      expect(service.emergencies()).toEqual([]);
      ownShip.set({ position: at(46) });
      TestBed.tick();
      enabled.set(true);
      TestBed.tick();
      expect(first()).toMatchObject({ type: 'mob', lastKnown: true, position: at(45) });
    });

    it('is ours: the position of the notification, else ours when it arrived', () => {
      raise({ path: 'notifications.mob', value: { position: at(45.5) } });
      expect(first()).toMatchObject({ source: 'own', lastKnown: true, position: at(45.5), bearing: expect.closeTo(0) });

      raise({ path: 'notifications.mob.b' });
      ownShip.set({ position: at(46) });
      TestBed.tick();
      expect(first().position).toEqual(at(45));

      raise({ path: 'notifications.mob.c', live: false });
      expect(first().position).toBeNull();
    });
  });

  it('gives what our sensors say, and nothing that Signal K timed out', () => {
    raise({ path: 'notifications.listing' });
    expect(service.ownSituation()).toEqual({ course: 180, speed: 3, heel: null, depth: null, windDirection: null, windSpeed: null });
    receive('self.navigation.attitude.roll', -Math.PI / 10);
    receive('self.environment.depth.belowTransducer', 1.2);
    expect(service.ownSituation()).toMatchObject({ heel: expect.closeTo(-18), depth: 1.2 });
    receive('self.environment.depth.belowSurface', 1.6);
    receive('self.navigation.attitude.roll', -0.3, SINCE, true);
    expect(service.ownSituation()).toMatchObject({ heel: null, depth: 1.6 });
  });
});
