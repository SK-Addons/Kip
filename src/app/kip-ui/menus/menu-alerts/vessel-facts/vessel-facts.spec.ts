import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import type { AisVessel, OwnShipState } from '../../../../core/data/ais-processing.service';
import { UnitsService } from '../../../../core/data/units.service';
import { formatNumber as n } from '../../../../widget-kit/text/number-format.util';
import { vesselFacts } from './vessel-facts';

const HERON = 'vessels.urn:mrn:imo:mmsi:316000002';
const NOW = Date.parse('2026-01-01T00:10:00.000Z');

describe('vesselFacts (NT-4)', () => {
  let units: UnitsService;
  const ownShip: OwnShipState = { position: { latitude: 45, longitude: -73 } };
  const heron: AisVessel = {
    id: HERON, context: HERON, type: 'vessel', ais: { class: 'A' }, name: 'Blue Heron', mmsi: '316000002', callsign: 'VE4GHJ',
    position: { latitude: 45 + 1.4 / 60, longitude: -73 }, courseOverGroundTrue: Math.PI / 4, speedOverGround: 1.5433, navState: 'at-anchor',
    design: { length: { overall: 11 }, aisShipType: { id: 37, name: 'Pleasure' } }, lastPositionAt: NOW - 25_000, lastUpdateAt: NOW
  };
  const facts = (target: AisVessel | undefined, own = ownShip) => vesselFacts(HERON, target, own, units, NOW).map(({ name, value }) => `${name}: ${value}`);

  beforeEach(() => { units = TestBed.inject(UnitsService); });

  it('says all that was received, in its order', () => {
    expect(facts(heron)).toEqual([
      `Bearing: 000°, ${n(1.4, 1)} nm`, `Course: 045°, ${n(3, 1)} kn`, 'State: At anchor', 'Type: 11 m, Pleasure', 'Call sign: VE4GHJ', 'MMSI: 316 000 002', 'Received: 25 s ago'
    ]);
  });

  it('has no line for what was not received', () => {
    expect(facts(undefined)).toEqual([]);
    expect(facts({
      ...heron, name: undefined, callsign: undefined, courseOverGroundTrue: undefined, navState: 'default', design: undefined, lastPositionAt: NOW - 180_000
    })).toEqual([`Bearing: 000°, ${n(1.4, 1)} nm`, `Speed: ${n(3, 1)} kn`, 'Received: 3 min ago']);
  });

  it('gives no bearing from a position of ours that is no longer current', () => {
    expect(facts(heron, { ...ownShip, positionStale: true })[0]).toContain('Course');
  });
});
