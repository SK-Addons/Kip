import { type IUnit, type IUnitGroup, unitOf } from '../../../core/data/unit-list';

/** One choice of a `choice-select`. */
export interface Choice {
  value: string;
  /** Its name: all that the field shows once it is chosen. */
  name: string;
  /** What it is, under its name in the list. */
  what?: string;
}

/** What to know of the units of a path to which Signal K gives none. */
export const NO_UNIT_NOTE = 'No unit in Signal K: the value is read as SI';

/** Choices under a title. */
export interface ChoiceGroup {
  label: string;
  choices: readonly Choice[];
}

/**
 * The groups of units as the choices of a `choice-select`: the short name of each unit over what it means and its symbol.
 *
 * @param groups The units to choose from, such as those of `getConversionsForPath()`.
 * @param chosen The unit chosen now: it stays in the list when it is not one of them, so that it is not lost.
 * @returns The groups of choices.
 * @example unitChoices(units.getConversionsForPath(path).conversions, 'knots')
 */
export function unitChoices(groups: readonly IUnitGroup[], chosen?: string | null): ChoiceGroup[] {
  const list = groups.map(({ group, units }) => ({ label: group, choices: units.map(choiceOf) }));
  const isListed = !chosen || list.some(({ choices }) => choices.some(({ value }) => value === chosen));
  const other = isListed ? undefined : unitOf(chosen);
  return other ? [...list, { label: 'In use', choices: [choiceOf(other)] }] : list;
}

/** A unit as a choice: Knots, over Nautical miles per hour · kn. */
function choiceOf({ measure, name, symbol, description }: IUnit): Choice {
  return { value: measure, name, what: [description, symbol === name ? '' : symbol].filter(Boolean).join(' · ') };
}
