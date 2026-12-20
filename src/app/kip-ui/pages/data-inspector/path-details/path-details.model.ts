import { States, type ISkMetadata, type ISkZone } from '../../../../core/interfaces/signalk-interfaces';
import { capitalize } from '../inspector-format';

/** A zone bar: the display scale from start to end, each zone at its bounds, the bounds as ticks. */
export interface ZoneBar {
  /** Each zone, in % of the bar. */
  segments: { left: number; width: number; state: string }[];
  /** Each bound, in % of the bar, with its value in the display unit. */
  ticks: { position: number; text: string }[];
  /** One line per zone, in the order of the zone states, e.g. "Warn 11 V – 12 V". */
  legend: string[];
}

/** One line of metadata. */
export interface MetaRow {
  label: string;
  kind: 'text' | 'lines' | 'missing' | 'yes' | 'no' | 'zones';
  text?: string;
  /** For `lines`: one line each. */
  lines?: string[];
  zones?: ZoneBar;
}

/** Related metadata, shown together. */
export interface MetaGroup {
  title: string;
  rows: MetaRow[];
}

/** Converts a value in the path's SI unit to the display unit and writes it. */
export type ShowValue = (value: number) => string;

const METHOD_KEYS = ['method', 'normalMethod', 'nominalMethod', 'alertMethod', 'warnMethod', 'alarmMethod', 'emergencyMethod'] as const;
/** Metadata fields the Signal K specification defines. */
const KNOWN_KEYS = new Set<string>([
  'units', 'displayUnits', ...METHOD_KEYS, 'zones', 'supportsPut', 'type', 'possibleValues', 'properties',
  'updateContract', 'timeout', 'displayName', 'description', 'shortName', 'longName', 'displayScale', 'example',
]);

/**
 * A path's metadata in related groups, each field in its place, only those the path has. Units show
 * as missing on a number without them: a widget cannot convert it. PUT support always shows. Fields
 * the specification does not define go to an "Out of spec" group.
 *
 * @param meta The path's metadata.
 * @param type KIP's type for the value.
 * @param show Writes a value of the path in the display unit chosen, with its symbol (zones, display scale).
 * @param showNumber Writes it without the symbol (the zone bar's ticks, where room is short).
 * @example metadataGroups(entry.meta, entry.type, v => `${convert(v)} V`, v => `${convert(v)}`)
 */
export function metadataGroups(meta: ISkMetadata | undefined, type: string, show: ShowValue, showNumber: ShowValue = show): MetaGroup[] {
  const m = (meta ?? {}) as unknown as Record<string, unknown>;
  const has = (key: string) => m[key] !== undefined && m[key] !== null && m[key] !== '';
  const text = (label: string, value: string): MetaRow => ({ label, kind: 'text', text: value });

  const units: MetaRow[] = [];
  if (has('units')) units.push(text('Units', String(m['units'])));
  else if (type === 'number') units.push({ label: 'Units', kind: 'missing' });
  if (has('displayUnits')) units.push(text('Display units', displayUnitsText(m['displayUnits'])));

  const alerts: MetaRow[] = [];
  // One line per level, in the order of the zone states: "Alert: [sound, visual]".
  const methods = METHOD_KEYS.filter(has).map(key => {
    const level = key === 'method' ? 'All' : capitalize(key.slice(0, -'Method'.length));
    return `${level}: [${listText(m[key])}]`;
  });
  if (methods.length) alerts.push({ label: 'Notification methods', kind: 'lines', lines: methods });
  const zones = Array.isArray(m['zones']) ? m['zones'] as ISkZone[] : [];
  if (zones.length) alerts.push({ label: 'Zones', kind: 'zones', zones: zoneBar(zones, meta?.displayScale, show, showNumber) });

  const control: MetaRow[] = [{ label: 'PUT support', kind: m['supportsPut'] === true ? 'yes' : 'no' }];
  if (has('type')) control.push(text('Type', String(m['type'])));
  if (has('possibleValues')) control.push(text('Possible values', possibleValuesText(m['possibleValues'])));
  if (has('properties')) control.push(text('Properties', propertiesText(m['properties'])));

  const updates: MetaRow[] = [];
  if (has('updateContract')) updates.push(text('Update contract', String(m['updateContract'])));
  if (has('timeout')) updates.push(text('Timeout', `${m['timeout']} s`));

  const names: MetaRow[] = [];
  if (has('displayName')) names.push(text('Display name', String(m['displayName'])));
  if (has('description')) names.push(text('Description', String(m['description'])));
  if (has('shortName')) names.push(text('Short name', String(m['shortName'])));
  if (has('longName')) names.push(text('Long name', String(m['longName'])));
  const scale = meta?.displayScale;
  if (scale && (isNumber(scale.lower) || isNumber(scale.upper))) {
    names.push(text('Display scale', `${bound(scale.lower, show)} – ${bound(scale.upper, show)}${scale.type && scale.type !== 'linear' ? ` (${scale.type})` : ''}`));
  }

  if (has('example')) names.push(text('Example', shortJson(m['example'])));

  const other = Object.keys(m).filter(key => !KNOWN_KEYS.has(key) && has(key)).sort()
    .map(key => text(key, shortJson(m[key])));

  return [
    { title: 'Units', rows: units },
    { title: 'Alerts', rows: alerts },
    { title: 'Control', rows: control },
    { title: 'Updates', rows: updates },
    { title: 'Names', rows: names },
    { title: 'Out of spec', rows: other },
  ].filter(group => group.rows.length > 0);
}

/**
 * The zones on a bar from the display scale's start to its end (else from the lowest to the highest
 * zone bound), with the bounds written in the display unit.
 *
 * @param zones The path's zones, in its SI unit.
 * @param scale The path's display scale.
 * @param show Writes a bound in the display unit, with its symbol (the legend).
 * @param showNumber Writes it without the symbol (the ticks).
 * @returns The bar; no segments or ticks when no bound gives it an end (the legend stays).
 */
export function zoneBar(zones: readonly ISkZone[], scale: ISkMetadata['displayScale'], show: ShowValue, showNumber: ShowValue = show): ZoneBar {
  const bounds = zones.flatMap(zone => [zone.lower, zone.upper]).filter(isNumber);
  const lower = isNumber(scale?.lower) ? scale.lower : bounds.length ? Math.min(...bounds) : undefined;
  const upper = isNumber(scale?.upper) ? scale.upper : bounds.length ? Math.max(...bounds) : undefined;
  const legend = [...zones]
    .sort((a, b) => stateOrder(a.state) - stateOrder(b.state) || (isNumber(a.lower) ? a.lower : -Infinity) - (isNumber(b.lower) ? b.lower : -Infinity))
    .map(zone => {
      return `${capitalize(String(zone.state ?? 'zone'))} ${bound(zone.lower, show)} – ${bound(zone.upper, show)}`;
    });
  if (lower === undefined || upper === undefined || upper <= lower) return { segments: [], ticks: [], legend };
  const at = (value: number) => Math.min(100, Math.max(0, (value - lower) / (upper - lower) * 100));
  const segments = zones.map(zone => {
    const left = at(isNumber(zone.lower) ? zone.lower : lower);
    return { left, width: Math.max(0, at(isNumber(zone.upper) ? zone.upper : upper) - left), state: String(zone.state ?? '') };
  }).filter(segment => segment.width > 0);
  const tickValues = [...new Set([lower, upper, ...bounds.filter(v => v > lower && v < upper)])].sort((a, b) => a - b);
  return { segments, ticks: tickValues.map(value => ({ position: at(value), text: showNumber(value) })), legend };
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** A zone or scale bound in the display unit; "…" when it is open (absent, or null from the server). */
function bound(value: unknown, show: ShowValue): string {
  return isNumber(value) ? show(value) : '…';
}

/** The zone states, from the calmest to the most severe (the order of `States`). */
const STATE_ORDER: string[] = Object.values(States);

function stateOrder(state: string): number {
  const index = STATE_ORDER.indexOf(state);
  return index < 0 ? STATE_ORDER.length : index;
}

function displayUnitsText(value: unknown): string {
  if (typeof value !== 'object' || value === null) return String(value);
  const unit = value as Record<string, unknown>;
  return [unit['targetUnit'], unit['symbol'] ? `(${unit['symbol']})` : ''].filter(Boolean).join(' ') || shortJson(value);
}

function listText(value: unknown): string {
  return Array.isArray(value) ? value.join(', ') : String(value);
}

function possibleValuesText(value: unknown): string {
  if (!Array.isArray(value)) return shortJson(value);
  return value.map(item => {
    const v = item as Record<string, unknown>;
    return v['title'] !== undefined ? `${v['title']} (${v['value']})` : String(v['value']);
  }).join(' · ');
}

function propertiesText(value: unknown): string {
  if (typeof value !== 'object' || value === null) return String(value);
  return Object.entries(value as Record<string, unknown>).map(([key, prop]) => {
    const units = typeof prop === 'object' && prop !== null ? (prop as Record<string, unknown>)['units'] : undefined;
    return units ? `${key} (${units})` : key;
  }).join(' · ');
}

function shortJson(value: unknown): string {
  if (typeof value !== 'object' || value === null) return String(value);
  const json = JSON.stringify(value);
  return json.length > 120 ? `${json.slice(0, 117)}…` : json;
}
