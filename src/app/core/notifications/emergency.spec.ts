import { describe, expect, it } from 'vitest';
import type { AisVessel, OwnShipState } from '../data/ais-processing.service';
import { fakeNotification } from '../../../test-helpers/notification.test-helper';
import { beaconOf, emergencySource, emergencyType, timeFromCall, vesselIdentity, wayTo } from './emergency';

const HERON = 'vessels.urn:mrn:imo:mmsi:316000002';
const BEACON = 'vessels.urn:mrn:imo:mmsi:972123456';
const KNOT = 1852 / 3600;

describe('emergency', () => {
  it('knows the types of Signal K by the path', () => {
    const type = (path: string) => emergencyType(fakeNotification({ path }));
    expect(type('notifications.mob')).toBe('mob');
    expect(type('notifications.mob.a987be59')).toBe('mob');
    expect(type('notifications.abandon')).toBe('abandon');
    expect(type('notifications.environment.fire')).toBeNull();
    expect(type('notifications.toString')).toBeNull();
  });

  it('says who speaks', () => {
    const source = (context: string, path = 'notifications.mob') => emergencySource(fakeNotification({ context, path }));
    expect(source('self')).toBe('own');
    expect(source(HERON)).toBe('vessel');
    expect(source(BEACON)).toBe('beacon');
    expect(source('self', 'notifications.mob.972123456')).toBe('beacon');
    for (const path of ['notifications.mob.972123456', 'notifications.mob.972123456.a987be59', 'notifications.mob.urn:mrn:imo:mmsi:972123456']) {
      expect(beaconOf(fakeNotification({ path }))).toBe('972123456');
    }
    expect(beaconOf(fakeNotification({ path: 'notifications.mob.9721' }))).toBeNull();
  });

  it('takes a SART and an EPIRB for beacons, but not for a man overboard', () => {
    for (const mmsi of ['970123456', '974123456']) {
      for (const change of [{ path: `notifications.mob.${mmsi}` }, { context: `vessels.urn:mrn:imo:mmsi:${mmsi}`, path: 'notifications.mob' }]) {
        const item = fakeNotification(change);
        expect([beaconOf(item), emergencySource(item), emergencyType(item)]).toEqual([mmsi, 'beacon', null]);
      }
    }
    expect(emergencyType(fakeNotification({ path: 'notifications.mob.972123456' }))).toBe('mob');
  });

  it('takes a position for the one of the call when both have about the same time', () => {
    const since = '2026-01-01T00:10:00.000Z';
    const at = Date.parse(since);
    expect([at, at - 60_000, at + 50_000, at - 60_001, at + 60_001, undefined].map(time => timeFromCall(time, since)))
      .toEqual([0, 60_000, 50_000, null, null, null]);
  });

  it('says who another vessel is, its MMSI even when nothing was received', () => {
    expect(vesselIdentity(HERON, undefined)).toEqual({ name: null, callsign: null, mmsi: '316000002', type: null, length: null });
    const target = { type: 'vessel', name: 'Blue Heron', callsign: 'VE4GHJ', design: { length: { overall: 11 }, aisShipType: { name: 'Pleasure' } } } as AisVessel;
    expect(vesselIdentity(HERON, target)).toEqual({ name: 'Blue Heron', callsign: 'VE4GHJ', mmsi: '316000002', type: 'Pleasure', length: 11 });
  });

  describe('wayTo', () => {
    /** A nautical mile to the north of our boat. */
    const target = { latitude: 45 + 1 / 60, longitude: -73 };
    const boat: OwnShipState = { position: { latitude: 45, longitude: -73 }, headingTrue: Math.PI / 2, courseOverGroundTrue: Math.PI, speedOverGround: 6 * KNOT };

    it('gives the bearing, the distance, the way to turn from the heading, and the time at our speed', () => {
      const way = wayTo(boat, target);
      expect(way.bearing).toBeCloseTo(0);
      expect(way.distance! / 1852).toBeCloseTo(1, 2);
      expect(way.turn).toBeCloseTo(-90);
      expect(way.eta! / 60_000).toBeCloseTo(10, 1);
    });

    it('turns the short way', () => {
      expect(wayTo({ ...boat, headingTrue: 350 * Math.PI / 180 }, target).turn).toBeCloseTo(10);
    });

    it('turns from the course without a heading, but not while the boat is stopped', () => {
      const noHeading = { ...boat, headingTrue: undefined };
      expect(Math.abs(wayTo(noHeading, target).turn!)).toBeCloseTo(180);
      expect(wayTo({ ...noHeading, speedOverGround: 0.4 * KNOT }, target)).toMatchObject({ turn: null, eta: null });
      expect(wayTo({ ...boat, speedOverGround: undefined }, target)).toMatchObject({ turn: expect.closeTo(-90), eta: null });
    });

    it('gives nothing without the two positions, or from a position of ours that is no longer current', () => {
      const nothing = { bearing: null, distance: null, turn: null, eta: null };
      expect(wayTo(boat, null)).toEqual(nothing);
      expect(wayTo({ ...boat, position: undefined }, target)).toEqual(nothing);
      expect(wayTo({ ...boat, positionStale: true }, target)).toEqual(nothing);
    });
  });
});
