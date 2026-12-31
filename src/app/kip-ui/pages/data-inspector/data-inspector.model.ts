import { toStaleness, type IPathStaleness } from '../../../core/data/data.service';
import type { ISkPathData } from '../../../core/interfaces/app-interfaces';
import type { ISkMetadata, TState } from '../../../core/interfaces/signalk-interfaces';
import { formatStaleAge } from '../../../widget-kit/stale/stale-age';

/** The value types KIP detects on a path. */
export const KIP_PATH_TYPES = ['number', 'boolean', 'string', 'Date', 'object'] as const;
export type KipPathType = typeof KIP_PATH_TYPES[number];

/** Filter chips; the chosen ones add up (a path must match all of them). */
export type InspectorFilter = 'stale' | 'nullValue' | 'put' | 'severalSources' | 'hasZones' | 'missingUnits';
export const INSPECTOR_FILTERS: readonly { id: InspectorFilter; label: string }[] = [
  { id: 'missingUnits', label: 'Missing units' },
  { id: 'nullValue', label: 'Null value' },
  { id: 'put', label: 'PUT support' },
  { id: 'severalSources', label: 'Several sources' },
  { id: 'hasZones', label: 'Has zones' },
  { id: 'stale', label: 'Stale' },
];

/** Which vessels' paths to list: our own, the others (AIS), or all. */
export type InspectorContext = 'self' | 'others' | 'all';

export interface InspectorQuery {
  text: string;
  type: KipPathType | null;
  filters: ReadonlySet<InspectorFilter>;
  context: InspectorContext;
}

/** One source of a path, as the inspector shows it. */
export interface InspectorSource {
  key: string;
  /** The source's value; while stale, its last good value. */
  value: unknown;
  staleness: IPathStaleness;
  /** "3 min ago" while stale, else empty. */
  ageText: string;
}

/** One path, as the inspector lists it. */
export interface InspectorPath {
  /** Full path, e.g. `self.electrical.batteries.start.voltage`. */
  path: string;
  /** The group it is listed under: the path without its last part. */
  parent: string;
  /** Its own part, e.g. `voltage`. */
  name: string;
  /** KIP's type for the value, empty while unknown. */
  type: string;
  meta: ISkMetadata | undefined;
  /** The path's value; while stale, its last good value. */
  value: unknown;
  /** The zone state Signal K gives the value. */
  state: TState;
  sources: InspectorSource[];
  /** Every source is stale. */
  stale: boolean;
  /** At least one source is stale. */
  staleAny: boolean;
  /** Fresh, but its value is null: the source sends no reading. */
  nullValue: boolean;
  /** "3 min ago" while every source is stale, else empty. */
  ageText: string;
  self: boolean;
  /** Lower-case text the search looks in: path, sources, display name, value. */
  searchText: string;
}

const COLLATOR = new Intl.Collator();

/** A row of the list: a group header or a path. */
export type InspectorListItem =
  | { kind: 'group'; key: string; label: string; count: number; staleCount: number; collapsed: boolean }
  | { kind: 'path'; key: string; entry: InspectorPath; first: boolean; last: boolean };

/**
 * Builds the inspector's view of one path from the data tree.
 *
 * @param data The path as `DataService.startSkDataFullTree()` gives it.
 * @param now The current time in ms, for the stale ages.
 * @returns The path, its sources and their staleness.
 * @example const entry = toInspectorPath(data, Date.now());
 */
export function toInspectorPath(data: ISkPathData, now: number): InspectorPath {
  const sources = Object.entries(data.sources ?? {}).map(([key, source]): InspectorSource => {
    const staleness = toStaleness(source?.sourceStaleSince, source?.sourceLastValue);
    return {
      key,
      value: snapshot(staleness.stale ? staleness.lastValue : source?.sourceValue),
      staleness,
      ageText: staleness.since ? formatStaleAge(now - staleness.since.getTime()) : '',
    };
  });
  const staleCount = sources.filter(source => source.staleness.stale).length;
  const stale = sources.length > 0 && staleCount === sources.length;
  const lastDot = data.path.lastIndexOf('.');
  const value = snapshot(data.staleSince ? data.lastValue : data.pathValue);
  const ages = sources.filter(source => source.staleness.since).map(source => source.staleness.since!.getTime());
  return {
    path: data.path,
    parent: lastDot > 0 ? data.path.slice(0, lastDot) : '',
    name: lastDot > 0 ? data.path.slice(lastDot + 1) : data.path,
    type: data.type ?? '',
    meta: data.meta,
    value,
    state: data.state,
    sources,
    stale,
    staleAny: staleCount > 0,
    nullValue: !stale && (data.pathValue === null || data.pathValue === undefined),
    ageText: stale && ages.length ? formatStaleAge(now - Math.max(...ages)) : '',
    self: data.path.startsWith('self.'),
    searchText: [data.path, ...sources.map(source => source.key), data.meta?.displayName ?? '', valueText(value)].join(' ').toLowerCase(),
  };
}

/**
 * Whether a path matches one filter chip.
 *
 * @param entry The path.
 * @param filter The chip.
 */
export function matchesFilter(entry: InspectorPath, filter: InspectorFilter): boolean {
  switch (filter) {
    case 'stale': return entry.staleAny;
    case 'nullValue': return entry.nullValue;
    case 'put': return entry.meta?.supportsPut === true;
    case 'severalSources': return entry.sources.length > 1;
    case 'hasZones': return (entry.meta?.zones?.length ?? 0) > 0;
    case 'missingUnits': return entry.type === 'number' && !entry.meta?.units;
  }
}

/** Whether a path matches the search, the type and the vessels chosen (not the chips). */
function matchesScope(entry: InspectorPath, query: Omit<InspectorQuery, 'filters'>, text: string): boolean {
  if (query.context === 'self' && !entry.self) return false;
  if (query.context === 'others' && entry.self) return false;
  if (query.type && entry.type !== query.type) return false;
  return !text || entry.searchText.includes(text);
}

/**
 * The paths that match the query: search, type, vessels, and every chosen chip.
 *
 * @param entries All paths.
 * @param query What the user chose.
 * @returns The matching paths, in the given order.
 */
export function filterPaths(entries: readonly InspectorPath[], query: InspectorQuery): InspectorPath[] {
  const text = query.text.trim().toLowerCase();
  const filters = [...query.filters];
  return entries.filter(entry => matchesScope(entry, query, text) && filters.every(filter => matchesFilter(entry, filter)));
}

/**
 * How many paths each chip would show, within the search, type and vessels chosen.
 *
 * @param entries All paths.
 * @param query What the user chose; its chips are not applied.
 */
export function filterCounts(entries: readonly InspectorPath[], query: Omit<InspectorQuery, 'filters'>): Record<InspectorFilter, number> {
  const text = query.text.trim().toLowerCase();
  const counts = Object.fromEntries(INSPECTOR_FILTERS.map(({ id }) => [id, 0])) as Record<InspectorFilter, number>;
  for (const entry of entries) {
    if (!matchesScope(entry, query, text)) continue;
    for (const { id } of INSPECTOR_FILTERS) if (matchesFilter(entry, id)) counts[id]++;
  }
  return counts;
}

/**
 * The list's rows: each group's header, then its paths while the group is open, sorted by path.
 * Groups start folded. The first and the last path of a group say so: they end its block.
 *
 * @param entries The paths to list.
 * @param expanded Keys of the open groups.
 * @param descending Sort Z to A.
 */
export function toListItems(entries: readonly InspectorPath[], expanded: ReadonlySet<string>, descending = false): InspectorListItem[] {
  const groups = new Map<string, InspectorPath[]>();
  for (const entry of entries) {
    const group = groups.get(entry.parent);
    if (group) group.push(entry); else groups.set(entry.parent, [entry]);
  }
  const order = (a: string, b: string) => descending ? COLLATOR.compare(b, a) : COLLATOR.compare(a, b);
  const items: InspectorListItem[] = [];
  for (const key of [...groups.keys()].sort(order)) {
    const folded = !expanded.has(key);
    // A folded group's paths are not shown: no need to sort them.
    const paths = folded ? groups.get(key)! : groups.get(key)!.sort((a, b) => order(a.name, b.name));
    items.push({ kind: 'group', key, label: key.replace(/^self\./, ''), count: paths.length, staleCount: paths.filter(p => p.staleAny).length, collapsed: folded });
    if (!folded) paths.forEach((entry, index) => items.push({ kind: 'path', key: entry.path, entry, first: index === 0, last: index === paths.length - 1 }));
  }
  return items;
}

/**
 * One page of the list. A page holds whole groups: the page size counts groups, never the paths in
 * them, so a group is never split across two pages.
 *
 * @param items The whole list.
 * @param pageIndex The page, from 0.
 * @param pageSize Groups per page.
 */
export function pageOf(items: readonly InspectorListItem[], pageIndex: number, pageSize: number): InspectorListItem[] {
  const first = pageIndex * pageSize;
  const page: InspectorListItem[] = [];
  let group = -1;
  for (const item of items) {
    if (item.kind === 'group') group++;
    if (group >= first + pageSize) break;
    if (group >= first) page.push(item);
  }
  return page;
}

/** A value as short text: objects show their keys. */
export function valueText(value: unknown): string {
  if (value === null || value === undefined) return '--';
  if (typeof value === 'object') return `{ ${Object.keys(value).join(', ')} }`;
  return String(value);
}

/** Objects are copied (as JSON text) so a later change of the tree does not show up in the list. */
function snapshot(value: unknown): unknown {
  if (typeof value !== 'object' || value === null) return value;
  try {
    return JSON.parse(JSON.stringify(value));
  } catch {
    return '[unserializable object]';
  }
}

/** The width the table keeps for the paths' names, in px, before a column gives way. */
const NAME_MIN_WIDTH = 200;
/** The columns beside the name and their widths in px, the same as in the component's styles. */
const COLUMN_WIDTHS = { expand: 40, kind: 44, value: 150, put: 56, type: 88, sources: 72, copy: 52, open: 36 } as const;
/** Every column of the table, in order. */
export const INSPECTOR_COLUMNS = ['expand', 'kind', 'name', 'value', 'put', 'type', 'sources', 'copy', 'open'];
/** A phone's: the paths start under the fold arrows, which have no column of their own. */
const PHONE_COLUMNS = ['kind', 'name', 'value', 'open'];
/** The columns that give way, first to last: the details of a path show them too. */
const OPTIONAL_COLUMNS = ['sources', 'type', 'copy', 'put'] as const;

export interface InspectorTableLayout {
  /** The columns shown. */
  columns: string[];
  /** The columns left take their narrow widths, and a stale path's age goes under its name. */
  narrow: boolean;
}

/**
 * The columns of the table that leave room for the paths' names: Sources, Type, Copy then PUT go as the table narrows,
 * then the others take their narrow widths. A phone always has the fewest columns, narrow.
 *
 * @param width The table's width in px; 0 while it is not known: all the columns.
 * @param isPhone The page is on a phone.
 * @returns The columns, in their order, and whether they are narrow.
 *
 * @example
 * tableLayout(720, false); // { columns: ['expand', 'kind', 'name', 'value', 'put', 'type', 'copy', 'open'], narrow: false }
 */
export function tableLayout(width: number, isPhone: boolean): InspectorTableLayout {
  if (isPhone) return { columns: PHONE_COLUMNS, narrow: true };
  const without = (count: number) => INSPECTOR_COLUMNS.filter(column => !(OPTIONAL_COLUMNS.slice(0, count) as readonly string[]).includes(column));
  let others = Object.values(COLUMN_WIDTHS).reduce((sum, column) => sum + column, 0);
  for (let removed = 0; removed <= OPTIONAL_COLUMNS.length; removed++) {
    if (!width || width - others >= NAME_MIN_WIDTH) return { columns: without(removed), narrow: false };
    if (removed < OPTIONAL_COLUMNS.length) others -= COLUMN_WIDTHS[OPTIONAL_COLUMNS[removed]];
  }
  return { columns: without(OPTIONAL_COLUMNS.length), narrow: true };
}

/** The icon of each type of value. */
const KIND_ICONS: Record<KipPathType, string> = { number: 'numbers', boolean: 'toggle_on', string: 'match_case', Date: 'schedule', object: 'data_object' };

/** The icon of a path's type of value; a question mark while the type is not known. */
export function kindIcon(type: string): string {
  return KIND_ICONS[type as KipPathType] ?? 'question_mark';
}
