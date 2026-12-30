import type { UnitsService } from '../../../core/data/units.service';
import { isAcknowledged, type INotification } from '../../../core/notifications/notifications.service';
import { formatNumber } from '../../../widget-kit/text/number-format.util';
import type { IFact } from './fact-table/fact-table.component';
import { formatPosition, formatTime } from './notification-format';
import { capitalized, MAX_FACTS } from './notification-reading';

/** The longest text of a notification's data that is shown. */
const MAX_TEXT = 24;

/** The lines that have something to say. */
export function present(facts: readonly { name: string; value: string | null | undefined | false }[]): IFact[] {
  return facts.filter((fact): fact is IFact => !!fact.value);
}

/**
 * The alarm itself: when it came to its level, how it warns or who took care of it, where on board, and its path (NT-4).
 *
 * @param item The notification.
 * @param now The present time, in ms.
 * @example <fact-table [facts]="alarmFacts(item(), now())" />
 */
export function alarmFacts(item: INotification, now: number): IFact[] {
  const { value, since, path } = item;
  const acknowledgedAt = value.status?.acknowledgedAt;
  return present([
    { name: 'Triggered', value: formatTime(since, now) },
    isAcknowledged(item) ? { name: 'Ack at', value: acknowledgedAt && formatTime(acknowledgedAt, now) }
      : { name: 'Method', value: capitalized(value.method.join(', ')) },
    { name: 'Location', value: value.location },
    // It may be cut after a dot or a colon.
    { name: 'Path', value: path.replace('notifications.', '').replace(/[.:]/g, end => `${end}\u200b`) }
  ]);
}

/**
 * What the app that raised the notification joined to it: the position, and its own data as it comes, in its order,
 * numbers and short texts only (NT-4).
 *
 * @param item The notification.
 * @param units KIP's units.
 * @example joinedFacts(item, units) // [{ name: 'Raised at', value: … }, { name: 'Cpa', value: '111.4' }]
 */
export function joinedFacts({ value }: INotification, units: UnitsService): IFact[] {
  const data = Object.entries(value.data ?? {})
    .map(([name, entry]) => ({ name: capitalized(name), value: dataText(entry) }));
  return present([
    { name: 'Raised at', value: formatPosition(value.position, units)?.join('\n') },
    ...present(data).slice(0, MAX_FACTS)
  ]);
}

function dataText(entry: unknown): string | null {
  if (typeof entry === 'number' && Number.isFinite(entry)) return formatNumber(entry, Number.isInteger(entry) ? 0 : 2);
  return typeof entry === 'string' && entry.length <= MAX_TEXT ? entry : null;
}
