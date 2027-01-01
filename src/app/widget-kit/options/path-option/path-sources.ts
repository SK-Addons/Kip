import type { DataService } from '../../../core/data/data.service';
import type { UnitsService } from '../../../core/data/units.service';
import { formatNumber, withSymbol } from '../../text/number-format.util';
import type { Choice, ChoiceGroup } from '../choice-select/choices';
import { AUTOMATIC, hasNoData, NO_DATA } from './path-rules';

/** Sources that sent something within this time of each other are sending together: for the explanation of Automatic only. */
const TOGETHER_MS = 30_000;

/**
 * The field of the source of a path, for a `choice-select`: Automatic first, then each source with its value now, when there
 * are several. With a priority set in Signal K, it sends KIP one source at a time: several at once means that there is none.
 *
 * @param data The live data.
 * @param path The Signal K path.
 * @param chosen The source chosen now: it stays in the list even when it sends nothing.
 * @param unit The display unit of the values.
 * @param units Converts them.
 * @returns The choices, and what to say under the field: why Automatic shows the value it does, or that the source chosen
 * sends nothing. Nothing for one that sends: its value is in the list.
 * @example sourceField(data, 'self.navigation.headingTrue', 'default', 'deg', units)
 */
export function sourceField(
  data: DataService, path: string | null, chosen: string | null, unit: string | null | undefined, units: UnitsService
): { groups: ChoiceGroup[]; hint: string | undefined } {
  const choices = sourceChoices(data, path, chosen, unit, units);
  const what = choices.find(({ value }) => value === chosen)?.what;
  const isSaid = !hasNoData(data, path) && (chosen === AUTOMATIC || what === NO_DATA);
  return { groups: [{ label: 'Sources', choices }], hint: isSaid ? what : undefined };
}

function sourceChoices(data: DataService, path: string | null, chosen: string | null, unit: string | null | undefined, units: UnitsService): Choice[] {
  const sources = Object.entries((path && data.getPathObject(path)?.sources) || {});
  const times = sources.map(([, { sourceTimestamp }]) => Date.parse(sourceTimestamp) || 0);
  const newest = Math.max(...times);
  const isRecent = sources.map(([, { sourceStaleSince }], i) => !sourceStaleSince && newest - times[i] <= TOGETHER_MS);

  const automatic = {
    value: AUTOMATIC, name: 'Automatic',
    what: isRecent.filter(Boolean).length > 1 ? 'No priority in Signal K: last value shown' : 'Signal K chooses the source'
  };
  // Signal K alone says when a value is stale: one that comes rarely is still the value, only not of this moment.
  const listed = sources.map(([value, { sourceValue, sourceStaleSince }], i) => {
    const text = valueText(sourceValue, unit, units);
    return { value, name: value, what: sourceStaleSince ? NO_DATA : isRecent[i] && text ? `${text} now` : text };
  });
  const isOther = !!chosen && chosen !== AUTOMATIC;
  const isGone = isOther && !listed.some(({ value }) => value === chosen);
  return [
    automatic,
    ...(listed.length > 1 || isOther ? listed : []),
    ...(isGone ? [{ value: chosen, name: chosen, what: NO_DATA }] : [])
  ];
}

/** A value in a unit, as a word of a list. An object has none. */
function valueText(value: unknown, unit: string | null | undefined, units: UnitsService): string {
  if (typeof value === 'boolean') return value ? 'On' : 'Off';
  if (typeof value !== 'number') return typeof value === 'string' ? value : '';
  const converted: unknown = unit ? units.convertToUnit(unit, value) : value;
  // Some units write a text, such as a position.
  if (typeof converted === 'string') return converted;
  return withSymbol(formatNumber(typeof converted === 'number' ? converted : value, 1), unit ? units.getSymbol(unit) : '');
}
