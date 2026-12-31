import { emergencySource } from '../../../core/notifications/emergency';
import { isEmergency, isOwn, levelOf, type INotification } from '../../../core/notifications/notifications.service';
import { titleCase } from '../../../widget-kit/devices/electrical-format';

/** How the user sorts the notifications. It never touches the emergencies. */
export type TNotificationSort = 'severity' | 'oldest' | 'group';

/** Notifications shown together, under their title when they have one. */
export interface INotificationGroup {
  title: string;
  items: INotification[];
}

/** The panel from top to bottom (NT-5): each family has our boat first, the other vessels after. */
export interface INotificationSections {
  emergencies: INotification[];
  own: INotificationGroup[];
  others: INotificationGroup[];
}

type TCompare = (a: INotification, b: INotification) => number;

const byAge: TCompare = (a, b) => Date.parse(a.since) - Date.parse(b.since);
const byLevel: TCompare = (a, b) => levelOf(b.value) - levelOf(a.value);
const byPath: TCompare = (a, b) => a.path.localeCompare(b.path) || a.context.localeCompare(b.context);
/** The most serious first, then the one that has waited the longest. */
const bySeverity: TCompare = (a, b) => byLevel(a, b) || byAge(a, b) || byPath(a, b);
const byOldest: TCompare = (a, b) => byAge(a, b) || byLevel(a, b) || byPath(a, b);

/**
 * Puts the notifications in the order of the panel. An acknowledgement changes nothing: a card does not move when the
 * user touches it.
 *
 * @param items The notifications to show.
 * @param sort What the user chose, for the notifications that are no emergency.
 * @param nameOf Names another vessel, by its Signal K context.
 * @returns The emergencies, then the notifications of our boat and of the others.
 * @example orderNotifications(service.shown(), 'severity', context => vesselName(context, targets))
 */
export function orderNotifications(items: readonly INotification[], sort: TNotificationSort, nameOf: (context: string) => string): INotificationSections {
  const emergencies = items.filter(isEmergency).sort((a, b) => Number(isAnotherVessel(a)) - Number(isAnotherVessel(b)) || byOldest(a, b));
  const rest = items.filter(item => !isEmergency(item));
  return {
    emergencies,
    own: inGroups(rest.filter(isOwn), sort, placeOf),
    others: inGroups(rest.filter(item => !isOwn(item)), sort, ({ context }) => nameOf(context))
  };
}

/** A beacon goes with our boat's emergencies: it may be one of the crew. */
function isAnotherVessel(item: INotification): boolean {
  return emergencySource(item) === 'vessel';
}

/** One group without a title, or one per title: the group with the most serious notification first. */
function inGroups(items: INotification[], sort: TNotificationSort, titleOf: (item: INotification) => string): INotificationGroup[] {
  if (!items.length) return [];
  if (sort !== 'group') return [{ title: '', items: items.sort(sort === 'oldest' ? byOldest : bySeverity) }];
  const groups = new Map<string, INotification[]>();
  for (const item of items.sort(bySeverity)) {
    const title = titleOf(item);
    const group = groups.get(title);
    if (group) group.push(item);
    else groups.set(title, [item]);
  }
  return [...groups].map(([title, members]) => ({ title, items: members }));
}

/** Its place on board, else the category of its path: `notifications.electrical.batteries…` is Electrical. */
function placeOf({ value, path }: INotification): string {
  return value.location || titleCase(path.split('.')[1]);
}
