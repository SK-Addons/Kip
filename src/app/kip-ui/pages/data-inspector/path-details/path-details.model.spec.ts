import { describe, expect, it } from 'vitest';
import { States, type ISkMetadata } from '../../../../core/interfaces/signalk-interfaces';
import { metadataGroups, zoneBar } from './path-details.model';

const show = (value: number) => `${value} V`;

describe('Path details metadata', () => {
  it('groups the fields in their order, shows only those present, and puts the rest out of spec', () => {
    const meta = {
      description: 'Voltage', displayName: 'Start battery voltage', units: 'V', timeout: 30, updateContract: 'periodic',
      alarmMethod: ['sound', 'visual'], warnMethod: ['visual'], zones: [{ state: States.Alarm, upper: 11 }], displayScale: { lower: 10, upper: 16, type: 'linear' },
      supportsPut: false, vendorThing: { a: 1 }
    } as unknown as ISkMetadata;
    const groups = metadataGroups(meta, 'number', show);
    expect(groups.map(g => [g.title, g.rows.map(r => r.label)])).toEqual([
      ['Units', ['Units']],
      ['Alerts', ['Notification methods', 'Zones']],
      ['Control', ['PUT support']],
      ['Updates', ['Update contract', 'Timeout']],
      ['Names', ['Display name', 'Description', 'Display scale']],
      ['Out of spec', ['vendorThing']],
    ]);
    expect(groups[1].rows[0].lines).toEqual(['Warn: [visual]', 'Alarm: [sound, visual]']);
    expect(groups[4].rows[2].text).toBe('10 V – 16 V');
  });

  it('shows missing units on a number only, and PUT support always', () => {
    expect(metadataGroups(undefined, 'number', show).map(g => g.rows.map(r => [r.label, r.kind]))).toEqual([[['Units', 'missing']], [['PUT support', 'no']]]);
    expect(metadataGroups({ supportsPut: true } as ISkMetadata, 'boolean', show).map(g => g.rows.map(r => [r.label, r.kind]))).toEqual([[['PUT support', 'yes']]]);
  });

  it('places each zone at its bounds on the display scale, with plain numbers as ticks and a legend line per zone in state order', () => {
    const bar = zoneBar([
      { state: States.Alarm, upper: 11 }, { state: States.Warn, lower: 15.5 }, { state: States.Warn, lower: 11, upper: 12 }
    ], { lower: 10, upper: 16, type: 'linear' }, show, value => `${value}`);
    expect(bar.segments.map(s => [s.state, Math.round(s.left), Math.round(s.width)])).toEqual([['alarm', 0, 17], ['warn', 92, 8], ['warn', 17, 17]]);
    // Ticks: numbers only; legend: one line per zone, by state (normal … emergency), then by bound.
    expect(bar.ticks.map(t => t.text)).toEqual(['10', '11', '12', '15.5', '16']);
    expect(bar.legend).toEqual(['Warn 11 V – 12 V', 'Warn 15.5 V – …', 'Alarm … – 11 V']);
  });

  it('treats null bounds from the server as open ends, without failing', () => {
    const meta = {
      zones: [{ state: States.Alarm, lower: null, upper: 10 }], displayScale: { lower: null, upper: 100, type: 'linear' }
    } as unknown as ISkMetadata;
    const groups = metadataGroups(meta, 'number', show);
    const zones = groups.flatMap(g => g.rows).find(r => r.kind === 'zones')!.zones!;
    expect(zones.legend).toEqual(['Alarm … – 10 V']);
    expect(groups.flatMap(g => g.rows).find(r => r.label === 'Display scale')?.text).toBe('… – 100 V');
  });
});
