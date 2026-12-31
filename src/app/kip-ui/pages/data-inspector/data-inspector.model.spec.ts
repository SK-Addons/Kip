import { describe, expect, it } from 'vitest';
import { States } from '../../../core/interfaces/signalk-interfaces';
import type { ISkPathData } from '../../../core/interfaces/app-interfaces';
import type { ISkMetadata } from '../../../core/interfaces/signalk-interfaces';
import { filterCounts, filterPaths, pageOf, tableLayout, toInspectorPath, toListItems, type InspectorQuery } from './data-inspector.model';

const NOW = new Date('2026-04-01T10:16:00Z').getTime();
const STALE_SINCE = '2026-04-01T10:02:00Z';
const source = (value: unknown, staleSince?: string, lastValue?: unknown) =>
  ({ sourceTimestamp: '2026-04-01T10:00:00Z', sourceValue: value, sourceStaleSince: staleSince, sourceLastValue: lastValue });
const data = (path: string, sources: ISkPathData['sources'], extra: Partial<ISkPathData> = {}): ISkPathData => ({
  path, pathValue: Object.values(sources)[0]?.sourceValue ?? null, pathTimestamp: undefined, type: 'number', state: States.Normal, sources, ...extra
});
const meta = (m: Partial<ISkMetadata>) => m as ISkMetadata;
const query = (q: Partial<InspectorQuery> = {}): InspectorQuery => ({ text: '', type: null, filters: new Set(), context: 'self', ...q });

const tree = [
  data('self.electrical.batteries.start.voltage', { n2k: source(12.7), victron: source(12.72), bms: source(null, STALE_SINCE, 12.8) }, { meta: meta({ units: 'V', zones: [{ state: States.Alarm, upper: 11 }] }) }),
  data('self.electrical.batteries.start.temperature', { n2k: source(null, STALE_SINCE, 294) }, { staleSince: STALE_SINCE, lastValue: 294, meta: meta({ units: 'K' }) }),
  data('self.electrical.switches.anchorLight.state', { n2k: source(true) }, { type: 'boolean', meta: meta({ supportsPut: true, displayName: 'Anchor light' }) }),
  data('self.tanks.fuel.0.currentLevel', { n2k: source(null) }),
  data('self.sensors.raw', { n2k: source(3) }),
  data('vessels.urn:mrn:imo:mmsi:123.navigation.speedOverGround', { ais: source(3.2) }, { meta: meta({ units: 'm/s' }) }),
].map(d => toInspectorPath(d, NOW));
const byPath = (path: string) => tree.find(entry => entry.path.endsWith(path))!;

describe('Data Inspector model', () => {
  it('splits a path into its group and its own name, and keeps each source with its staleness', () => {
    const voltage = byPath('start.voltage');
    expect([voltage.parent, voltage.name]).toEqual(['self.electrical.batteries.start', 'voltage']);
    expect(voltage.sources.map(s => [s.key, s.value, s.staleness.stale, s.ageText])).toEqual([
      ['n2k', 12.7, false, ''], ['victron', 12.72, false, ''], ['bms', 12.8, true, '14 min ago']
    ]);
    expect([voltage.stale, voltage.staleAny]).toEqual([false, true]);
  });

  it('marks a path stale when every source is, with its last value and age; a null without staleness is no reading', () => {
    const temperature = byPath('temperature');
    expect([temperature.stale, temperature.value, temperature.ageText, temperature.nullValue]).toEqual([true, 294, '14 min ago', false]);
    expect(byPath('currentLevel').nullValue).toBe(true);
  });

  it('filters by search, type and vessels, and every chosen chip must match', () => {
    expect(filterPaths(tree, query({ text: 'ANCHOR' })).map(e => e.name)).toEqual(['state']);
    expect(filterPaths(tree, query({ type: 'boolean' })).map(e => e.name)).toEqual(['state']);
    expect(filterPaths(tree, query({ context: 'others' })).map(e => e.name)).toEqual(['speedOverGround']);
    expect(filterPaths(tree, query({ filters: new Set(['stale']) })).map(e => e.name)).toEqual(['voltage', 'temperature']);
    expect(filterPaths(tree, query({ filters: new Set(['stale', 'severalSources']) })).map(e => e.name)).toEqual(['voltage']);
    expect(filterPaths(tree, query({ filters: new Set(['put']) })).map(e => e.name)).toEqual(['state']);
    expect(filterPaths(tree, query({ filters: new Set(['missingUnits']) })).map(e => e.name)).toEqual(['currentLevel', 'raw']);
    expect(filterPaths(tree, query({ filters: new Set(['hasZones']) })).map(e => e.name)).toEqual(['voltage']);
  });

  it('counts each chip within the search, type and vessels chosen', () => {
    expect(filterCounts(tree, query())).toEqual({ stale: 2, nullValue: 1, put: 1, severalSources: 1, hasZones: 1, missingUnits: 2 });
    expect(filterCounts(tree, query({ text: 'batteries' }))).toMatchObject({ stale: 2, put: 0, missingUnits: 0 });
  });

  it('lists each open group with its paths sorted, keeps the others folded, and marks the ends of a group', () => {
    const all = filterPaths(tree, query());
    const items = toListItems(all, new Set(all.map(e => e.parent)));
    expect(items.map(i => i.kind === 'group' ? `[${i.label}]` : i.entry.name)).toEqual([
      '[electrical.batteries.start]', 'temperature', 'voltage', '[electrical.switches.anchorLight]', 'state', '[sensors]', 'raw', '[tanks.fuel.0]', 'currentLevel'
    ]);
    expect(items.filter(i => i.kind === 'path').map(i => i.kind === 'path' && [i.first, i.last]).slice(0, 3)).toEqual([[true, false], [false, true], [true, true]]);
    expect(items[0]).toMatchObject({ count: 2, staleCount: 2 });

    const folded = toListItems(all, new Set(['self.electrical.switches.anchorLight']));
    expect(folded.map(i => i.kind === 'group' ? `[${i.label}]` : i.entry.name)).toEqual([
      '[electrical.batteries.start]', '[electrical.switches.anchorLight]', 'state', '[sensors]', '[tanks.fuel.0]'
    ]);
  });

  it('fills a page with whole groups: the page size counts groups, not their paths', () => {
    const all = filterPaths(tree, query());
    const items = toListItems(all, new Set(all.map(e => e.parent)));
    const label = (i: typeof items[number]) => i.kind === 'group' ? `[${i.label}]` : i.entry.name;
    expect(pageOf(items, 0, 2).map(label)).toEqual(['[electrical.batteries.start]', 'temperature', 'voltage', '[electrical.switches.anchorLight]', 'state']);
    expect(pageOf(items, 1, 2).map(label)).toEqual(['[sensors]', 'raw', '[tanks.fuel.0]', 'currentLevel']);
    expect(pageOf(items, 2, 2)).toEqual([]);
  });
});

describe('tableLayout', () => {
  const ALL = ['expand', 'kind', 'name', 'value', 'put', 'type', 'sources', 'copy', 'open'];
  const FEWEST = ['expand', 'kind', 'name', 'value', 'open'];

  it('shows every column while the names keep 200px, and before the table is measured', () => {
    expect(tableLayout(738, false)).toEqual({ columns: ALL, narrow: false });
    expect(tableLayout(0, false)).toEqual({ columns: ALL, narrow: false });
  });

  it('drops Sources, Type, Copy, then PUT as the table narrows', () => {
    expect(tableLayout(737, false).columns).toEqual(['expand', 'kind', 'name', 'value', 'put', 'type', 'copy', 'open']);
    expect(tableLayout(665, false).columns).toEqual(['expand', 'kind', 'name', 'value', 'put', 'copy', 'open']);
    expect(tableLayout(577, false).columns).toEqual(['expand', 'kind', 'name', 'value', 'put', 'open']);
    expect(tableLayout(525, false)).toEqual({ columns: FEWEST, narrow: false });
  });

  it('narrows the columns left once none can go', () => {
    expect(tableLayout(469, false)).toEqual({ columns: FEWEST, narrow: true });
  });

  it('has the fewest columns on a phone, without one for the fold arrows', () => {
    expect(tableLayout(900, true)).toEqual({ columns: ['kind', 'name', 'value', 'open'], narrow: true });
  });
});
