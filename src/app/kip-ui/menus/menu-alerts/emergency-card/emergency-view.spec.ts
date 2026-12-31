import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { DataService } from '../../../../core/data/data.service';
import { UnitsService } from '../../../../core/data/units.service';
import type { IEmergency } from '../../../../core/notifications/emergency';
import { NO_READING, type Reading } from '../../../../widget-kit/runtime/widget-reading';
import { formatNumber as n } from '../../../../widget-kit/text/number-format.util';
import { fakeEmergency, fakeNotification, NO_SITUATION, type FakeNotification } from '../../../../../test-helpers/notification.test-helper';
import { emergencyView, type IEmergencySource, type IEmergencyView } from './emergency-view';

const SINCE = '2026-01-01T07:21:00.000Z';
const HERON = 'vessels.urn:mrn:imo:mmsi:316000002';
const KNOT = 1852 / 3600;
const MINUTE = 60_000;
const position = { latitude: 45.4715, longitude: -73.5183 };
const POSITION = ["45° 28.29' N", "073° 31.10' W"];
const kestrel = { name: 'Kestrel', callsign: 'VA2ABC', mmsi: '316000000', type: 'Sailing', length: 12 };
const heron = { name: 'Blue Heron', callsign: 'VE4GHJ', mmsi: '316000002', type: 'Pleasure craft', length: 11 };
const way = { bearing: 48.2, distance: 556, turn: 96.4, eta: 3 * MINUTE };
const situation = { course: 308, speed: 2.1 * KNOT, heel: -18.2, depth: 1.2, windDirection: 347, windSpeed: 18.4 * KNOT };

describe('emergencyView', () => {
  let units: UnitsService;

  beforeEach(() => {
    TestBed.overrideProvider(DataService, { useValue: { getPathUnitType: (path: string) => path.includes('depth.belowTransducer') ? 'm' : null } });
    units = TestBed.inject(UnitsService);
  });

  const view = (notification: FakeNotification, known: Partial<IEmergency> = {}, more: Partial<IEmergencySource> = {}): IEmergencyView => {
    const item = fakeNotification({ since: SINCE, ...notification, value: { state: 'emergency', message: '', ...notification.value } });
    return emergencyView({
      emergency: fakeEmergency({ item, position, ...known }), vessel: '', situation, reading: null, pathName: 'the path', large: false,
      now: Date.parse(SINCE) + 3 * MINUTE, ...more
    }, units);
  };
  const figures = ({ figures: all }: IEmergencyView) => all.map(({ label, value, unit, degree }) => `${label} ${value}${degree ? '°' : ''}${unit && ` ${unit}`}`);
  const facts = ({ facts: all }: IEmergencyView) => all.map(({ name, value }) => `${name}: ${value}`);

  describe('another vessel', () => {
    const show = (notification: FakeNotification = {}, known: Partial<IEmergency> = {}, more: Partial<IEmergencySource> = {}) =>
      view({ context: HERON, path: 'notifications.fire', ...notification }, { vessel: heron, ...way, ...known }, { vessel: 'Blue Heron', ...more });

    it('says the essentials: who, what, where and in how long', () => {
      const shows = show();
      expect(shows).toMatchObject({ icon: 'directions_boat', heading: 'Blue Heron', title: 'Fire', turn: null, eta: { time: '3 min', speed: '' }, facts: [], position: [] });
      expect(figures(shows)).toEqual(['Bearing 048°', `Distance ${n(0.3, 2)} nm`]);
    });

    it('adds the detail once large: the way to turn, and what is said on the radio', () => {
      const shows = show({}, {}, { large: true });
      expect(shows).toMatchObject({ turn: { angle: 96.4, text: '96° to starboard' }, eta: { time: '3 min', speed: `at ${n(2.1, 1)} kn` }, readOut: false, updates: false });
      expect(facts(shows)).toEqual([
        'Call sign: VE4GHJ', 'MMSI: 316 000 002', `Position: ${POSITION.join('\n')}`, 'Since: 07:21 UTC', 'Type: Pleasure craft, 11 m'
      ]);
    });

    it('does not write twice the MMSI that names it, and leaves out what it does not know', () => {
      const shows = show({}, { vessel: { ...kestrel, name: null, callsign: null, mmsi: '316000002', type: null, length: null }, position: null, bearing: null, distance: null, turn: null, eta: null },
        { vessel: 'MMSI 316 000 002', large: true });
      expect(facts(shows)).toEqual(['Since: 07:21 UTC']);
      expect(shows).toMatchObject({ figures: [], turn: null, eta: null });
    });

    it('NT-8 always says how old the position is, silent or not', () => {
      const positionAt = Date.parse(SINCE) - 9 * MINUTE;
      expect(facts(show({}, { positionAt }, { large: true }))).toContain(`Position: ${POSITION.join('\n')}\n12 min ago`);
      expect(show({}, { positionAt }, { large: true }).age).toBe('');
      expect(show({}, { positionAt }).age).toBe('Position, 12 min ago');
      expect(show({}, { positionAt, lastKnown: true }).age).toBe('Last known position, 12 min ago');
      expect(show({}, { positionAt, bearing: null, distance: null }).age).toBe('');
      expect(show({ path: 'notifications.mob' }, { lastKnown: true }).age).toBe('');
    });

    it('says "Last known" for a man overboard, and with its age once it went silent', () => {
      expect(facts(show({ path: 'notifications.mob' }, { lastKnown: true }, { large: true }))).toContain(`Last known: ${POSITION.join('\n')}`);
      const positionAt = Date.parse(SINCE) - 9 * MINUTE;
      expect(facts(show({}, { lastKnown: true, positionAt }, { large: true }))).toContain(`Last known: ${POSITION.join('\n')}\n12 min ago`);
    });

    it('has its message as its title when it is none of the known types', () => {
      expect(show({ path: 'notifications.dsc', value: { message: 'Distress received' } })).toMatchObject({ title: 'Distress received', untyped: true, message: '' });
    });
  });

  describe('a beacon', () => {
    const show = (path: string, message = '') =>
      view({ path, value: { message } }, { vessel: { ...kestrel, mmsi: '972123456' }, ...way });

    it('has its detail at once, with its own number and position', () => {
      const shows = show('notifications.mob.972123456');
      expect(shows).toMatchObject({ icon: 'sensors', heading: 'AIS beacon', title: 'Man overboard', turn: { text: '96° to starboard' } });
      expect(facts(shows)).toEqual(['Beacon: 972 123 456', `Position: ${POSITION.join('\n')}`, 'Since: 07:21 UTC']);
    });

    it('is not called a man overboard when it is an EPIRB', () => {
      expect(show('notifications.mob.974123456', 'EPIRB detected')).toMatchObject({ heading: 'AIS beacon', title: 'EPIRB detected', untyped: true });
    });
  });

  describe('our boat', () => {
    const show = (type: string, more: Partial<IEmergencySource> = {}, value: FakeNotification['value'] = {}) => view({ path: `notifications.${type}`, value }, { vessel: kestrel }, more);

    it('says what to read out at the first call, in the order of a Mayday, then the place and the message', () => {
      const shows = show('fire', {}, { location: 'Engine room', message: 'Smoke' });
      expect(shows).toMatchObject({ icon: 'emergency_home', heading: 'Fire', title: '', message: '', readOut: true, figures: [], position: [] });
      expect(facts(shows)).toEqual([
        'Vessel: Kestrel', 'Call sign: VA2ABC', 'MMSI: 316 000 000', `Position: ${POSITION.join('\n')}`, 'Since: 07:21 UTC', 'Type: Sailing, 12 m',
        'Where: Engine room', 'Message: Smoke'
      ]);
    });

    it('does not repeat a message that says the type', () => {
      expect(facts(show('fire', {}, { message: 'FIRE' })).join()).not.toContain('Message');
    });

    it('goes back to who fell overboard: the way to the place, at once', () => {
      const shows = view({ path: 'notifications.mob' }, { vessel: kestrel, lastKnown: true, ...way });
      expect(figures(shows)).toEqual(['Bearing 048°', `Distance ${n(0.3, 2)} nm`]);
      expect(shows).toMatchObject({ heading: 'Man overboard', turn: { text: '96° to starboard' }, eta: { speed: `at ${n(2.1, 1)} kn` }, readOut: false, updates: false });
      expect(facts(shows)).toEqual(['Vessel: Kestrel', 'Call sign: VA2ABC', 'MMSI: 316 000 000', `Last known: ${POSITION.join('\n')}`, 'Since: 07:21 UTC']);
    });

    it.each([
      ['fire', [], ['Course 308°', `Speed ${n(2.1, 1)} kn`], []],
      ['flooding', [], ['Course 308°', `Speed ${n(2.1, 1)} kn`], ['Heel: 18° to port']],
      ['listing', ['Heel 18° to port'], ['Heel 18° to port'], ['Course: 308°', `Speed: ${n(2.1, 1)} kn`]],
      ['grounding', [`Depth ${n(1.2, 1)} m`], [`Depth ${n(1.2, 1)} m`], []],
      ['adrift', [`Drift ${n(2.1, 1)} kn`, 'Toward 308°'], [`Drift ${n(2.1, 1)} kn`, 'Toward 308°'], [`Wind: 347°, ${n(18.4, 1)} kn`]]
    ])('measures what %s is about at the first call, then what changes', (type, firstCall, updates, others) => {
      expect(figures(show(type))).toEqual(firstCall);
      const shows = show(type, { large: true });
      expect(figures(shows)).toEqual(updates);
      expect(shows.others.map(({ name, value }) => `${name}: ${value}`)).toEqual(others);
      expect(shows).toMatchObject({ position: POSITION, updates: true });
      expect(facts(shows)).toEqual(['Vessel: Kestrel', 'Call sign: VA2ABC', 'MMSI: 316 000 000', 'Since: 07:21 UTC', 'Type: Sailing, 12 m']);
    });

    it('leaves out what the boat does not measure', () => {
      const shows = view({ path: 'notifications.adrift' }, { position: null }, { large: true, situation: NO_SITUATION });
      expect(shows).toMatchObject({ position: [], figures: [], others: [] });
      expect(facts(shows)).toEqual(['Since: 07:21 UTC']);
    });

    it('shows the number of the path when it is none of the known types, else what changes', () => {
      const reading: Reading<unknown> = { ...NO_READING, value: 0.34, unit: 'm' };
      const more = { reading, pathName: 'Bilge level' };
      expect(show('tanks.bilge', more)).toMatchObject({ heading: 'Bilge level', untyped: true, figures: [{ label: '', value: n(0.34, 2) }] });
      expect(figures(show('tanks.bilge', more, { message: 'High water' }))).toEqual([`Bilge level ${n(0.34, 2)} m`]);
      expect(figures(show('tanks.bilge', { ...more, large: true }, { message: 'High water' }))).toEqual([`Bilge level ${n(0.34, 2)} m`]);
      expect(figures(show('tanks.bilge', { large: true }))).toEqual(['Course 308°', `Speed ${n(2.1, 1)} kn`]);
      expect(figures(show('tanks.bilge', { reading: { ...reading, value: 'high' } }))).toEqual([]);
    });
  });
});
