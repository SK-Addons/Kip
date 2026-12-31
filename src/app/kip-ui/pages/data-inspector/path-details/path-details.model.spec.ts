import { describe, expect, it } from 'vitest';
import { States, type ISkMetadata, type ISkZone } from '../../../../core/interfaces/signalk-interfaces';
import { metadataGroups, zoneLines } from './path-details.model';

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
      ['Alerts', ['Notification methods']],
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

  it('says each zone in words, by state then by bound', () => {
    expect(zoneLines([{ state: States.Alarm, upper: 11 }, { state: States.Warn, lower: 15.5 }, { state: States.Warn, lower: 11, upper: 12 }], show)).toEqual([
      { state: 'warn', text: 'Warn 11 V – 12 V' }, { state: 'warn', text: 'Warn 15.5 V – …' }, { state: 'alarm', text: 'Alarm … – 11 V' }
    ]);
  });

  it('treats null bounds from the server as open ends, without failing', () => {
    const zones = [{ state: States.Alarm, lower: null, upper: 10 }] as unknown as ISkZone[];
    expect(zoneLines(zones, show)[0].text).toBe('Alarm … – 10 V');
    const meta = { zones, displayScale: { lower: null, upper: 100, type: 'linear' } } as unknown as ISkMetadata;
    expect(metadataGroups(meta, 'number', show).flatMap(g => g.rows).find(r => r.label === 'Display scale')?.text).toBe('… – 100 V');
  });
});
