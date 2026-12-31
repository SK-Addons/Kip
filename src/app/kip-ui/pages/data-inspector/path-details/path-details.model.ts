import { States, type ISkMetadata, type ISkZone, type TState } from '../../../../core/interfaces/signalk-interfaces';
import { capitalize } from '../inspector-format';

/** One zone in words, under the bar of the zones: "Warn 11 V – 12 V". */
export interface ZoneLine {
  state: TState;
  text: string;
}

/** One line of metadata. */
export interface MetaRow {
  label: string;
  kind: 'text' | 'lines' | 'missing' | 'yes' | 'no';
  text?: string;
  /** For `lines`: one line each. */
  lines?: string[];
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
 * the specification does not define go to an "Out of spec" group. The zones are not here: they are with the value.
 *
 * @param meta The path's metadata.
 * @param type KIP's type for the value.
 * @param show Writes a value of the path in the display unit chosen, with its symbol (display scale).
 * @example metadataGroups(entry.meta, entry.type, v => `${convert(v)} V`)
 */
export function metadataGroups(meta: ISkMetadata | undefined, type: string, show: ShowValue): MetaGroup[] {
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
 * The zones in words, one line each, from the calmest to the most severe, then as they are on the scale.
 *
 * @param zones The path's zones, in its SI unit.
 * @param show Writes a bound in the display unit, with its symbol.
 * @example zoneLines(meta.zones, v => `${v} V`) // [{ state: 'warn', text: 'Warn 11 V – 12 V' }]
 */
export function zoneLines(zones: readonly ISkZone[], show: ShowValue): ZoneLine[] {
  return [...zones]
    .sort((a, b) => stateOrder(a.state) - stateOrder(b.state) || (isNumber(a.lower) ? a.lower : -Infinity) - (isNumber(b.lower) ? b.lower : -Infinity))
    .map(({ state, lower, upper }) => ({ state, text: `${capitalize(String(state ?? 'zone'))} ${bound(lower, show)} – ${bound(upper, show)}` }));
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
