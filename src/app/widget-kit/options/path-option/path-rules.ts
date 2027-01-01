import { disabled, required, validate, type FieldContext, type SchemaPath, type SchemaPathTree } from '@angular/forms/signals';
import type { DataService } from '../../../core/data/data.service';
import { repairedUnit } from '../../../core/data/unit-list';
import type { UnitsService } from '../../../core/data/units.service';
import type { IPathMetaData } from '../../../core/interfaces/app-interfaces';
import type { PathSettings, PathSpec } from '../../../core/widget/widget-options';

/** Which paths the user may choose. */
export interface PathChoice {
  /** Only paths of the user's own vessel. */
  ownOnly: boolean;
  /** Only paths that the server publishes; false when the user turned path validation off. */
  publishedOnly: boolean;
}

/**
 * The published paths that suit a widget: of the type it needs, with zones or a PUT handler when it needs them.
 *
 * @param data The live data.
 * @param spec What the widget says of the path.
 * @param ownOnly Only the paths of the user's own vessel.
 * @returns The paths, with their metadata.
 * @example suitablePaths(data, spec, true).map(item => item.path)
 */
export function suitablePaths(data: DataService, spec: PathSpec, ownOnly: boolean): IPathMetaData[] {
  return data.getPathsAndMetaByType(spec.pathType as string, spec.supportsPut ?? false, spec.zonesOnlyPaths ?? false, ownOnly);
}

// A new error each time: Signal Forms writes into an error the field it belongs to.
/**
 * The error of a path that the widget needs and that is not set. It says which paths the list offers, when only some
 * are: shown at once, it is there while the user looks for one.
 *
 * @param spec What the widget says of the path; without it, any path.
 * @example missingPath({ supportsPut: true }).message; // 'Choose a path that accepts commands.'
 */
export const missingPath = (spec: Pick<PathSpec, 'supportsPut' | 'zonesOnlyPaths'> = {}) => ({
  kind: 'required',
  message: spec.zonesOnlyPaths ? 'Choose a path with zones.' : spec.supportsPut ? 'Choose a path that accepts commands.' : 'Choose a path.'
});
/** The error of a path that is not among those to choose from. */
export const unknownPath = () => ({ kind: 'requireMatch', message: 'Unknown path. Choose one from the list.' });

/** The error of a path that the widget suggests, needs, and that has no data. */
export const pathWithoutData = () => ({ kind: 'noData', message: `${NO_DATA}. Choose another path.` });

/** Whether a path is one of `suitablePaths()`. */
export function isSuitable(data: DataService, path: string, spec: PathSpec, ownOnly: boolean): boolean {
  return suitablePaths(data, spec, ownOnly).some(item => item.path === path);
}

/**
 * Whether Signal K gives nothing at a path now: it does not exist on the boat, or what sends it is off. The two look the
 * same from here.
 *
 * @param data The live data.
 * @param path The Signal K path.
 * @returns `true` without data.
 * @example hasNoData(data, 'self.environment.current.drift')
 */
export function hasNoData(data: DataService, path: string | null): boolean {
  return !path || !data.hasData(path);
}

/** The source that stands for the value that Signal K gives the path. */
export const AUTOMATIC = 'default';
/** Said of what sends nothing now: a path, a source. */
export const NO_DATA = 'No data now';

/** What a path was when its form opened. */
export interface OpenedPath {
  path: string | null;
  /**
   * It can stay as it is without data, which shows when it comes: a path that the user chose earlier, or one that the
   * widget suggests and can do without.
   */
  canWait: boolean;
}

/**
 * Whether a path is one that stays as the form opened it, without data: `OpenedPath.canWait`.
 *
 * @example isWaiting(data, 'self.environment.current.drift', { path: 'self.environment.current.drift', canWait: true })
 */
export function isWaiting(data: DataService, path: string | null, opened: OpenedPath | undefined): boolean {
  return !!path && !!opened?.canWait && path === opened.path && hasNoData(data, path);
}

/** Whether the path chosen, if any, is one the user may choose. */
function isAllowed(data: DataService, path: string | null, spec: PathSpec, choice: PathChoice, opened?: OpenedPath): boolean {
  if (!choice.publishedOnly) return true;
  if (!path) return spec.pathRequired === false;
  return hasNoData(data, path) ? isWaiting(data, path, opened) : isSuitable(data, path, spec, choice.ownOnly);
}

/**
 * The error of a path, if it has one.
 *
 * @param data The live data.
 * @param path The path chosen.
 * @param spec What the widget says of it.
 * @param choice Which paths the user may choose.
 * @param opened What the path was when the form opened.
 * @returns The error, or undefined.
 * @example validate(path, ({ value }) => pathError(data, value(), spec, choice()))
 */
export function pathError(data: DataService, path: string | null, spec: PathSpec, choice: PathChoice, opened?: OpenedPath): { kind: string; message: string } | undefined {
  if (isAllowed(data, path, spec, choice, opened)) return undefined;
  if (!path) return missingPath(spec);
  return path === opened?.path && hasNoData(data, path) ? pathWithoutData() : unknownPath();
}

/** Whether the display unit of the path is the user's to choose. */
export function hasUnitChoice(spec: PathSpec): boolean {
  return spec.pathType === 'number' && spec.showConvertUnitTo !== false && !spec.zonesOnlyPaths;
}

/** Whether the path has a display unit that the user chooses. */
function hasUnit(path: PathSettings, spec: PathSpec): boolean {
  return hasUnitChoice(spec) && 'convertUnitTo' in path;
}

/**
 * The display unit to edit, from the one saved: the unit to start with when there is none. Any other is kept, even one that
 * is not for the path, as what the widget shows would change without a word; `repairedUnit()` says which ones are wrong.
 *
 * @param path The Signal K path.
 * @param unit The unit saved.
 * @param data The live data.
 * @param units Gives the units of the path.
 * @param asNumber The widget draws the value: no unit that writes a text.
 * @returns The unit.
 * @example openUnit('self.navigation.position.latitude', 'deg', data, units) // 'pdeg'
 */
export function openUnit(path: string | null, unit: string | null | undefined, data: DataService, units: UnitsService, asNumber = false): string {
  const saved = repairedUnit(path, unit ?? '');
  return saved || !path || hasNoData(data, path) ? saved : units.getConversionsForPath(path, asNumber).base;
}

/**
 * The settings of a saved path, ready to edit. It keeps what was saved, with or without data; a path saved without a source
 * or a sample time gets one.
 *
 * @param path The path's settings.
 * @param spec What the widget says of the path.
 * @param data The live data.
 * @param units Gives the units of the path.
 * @returns The settings to edit.
 * @example field().value.update(path => openPath(path, spec, data, units))
 */
export function openPath<P extends PathSettings>(path: P, spec: PathSpec, data: DataService, units: UnitsService): P {
  return {
    ...path, source: path.source || AUTOMATIC, sampleTime: path.sampleTime ?? 500,
    ...(hasUnit(path, spec) && { convertUnitTo: openUnit(path.path, path.convertUnitTo, data, units) })
  };
}

/**
 * The settings of a path that the user has just chosen: with its own unit, and its source when it still has it.
 *
 * @param path The path's settings, the path chosen in them.
 * @param spec What the widget says of the path.
 * @param data The live data.
 * @param units Gives the path's unit.
 * @param asNumber The widget draws the value: no unit that writes a text.
 * @returns The settings to edit.
 * @example field().value.set(choosePath(path, spec, data, units))
 */
export function choosePath<P extends PathSettings>(path: P, spec: PathSpec, data: DataService, units: UnitsService, asNumber = false): P {
  // While the user types, or a path that waits for its data: what was set stays, for when it comes back.
  if (!path.path || hasNoData(data, path.path)) return path;
  const sources = data.getPathObject(path.path)?.sources ?? {};
  const source = path.source && path.source in sources ? path.source : AUTOMATIC;
  return { ...path, source, ...(hasUnit(path, spec) && { convertUnitTo: units.getConversionsForPath(path.path, asNumber).base }) };
}

/** How a rule reads the values of the form. */
export type ValueOf = FieldContext<unknown>['valueOf'];

/**
 * The rules of a path that the user can configure. To call in the form's schema.
 *
 * @param path The path in the schema.
 * @param specOf Gives what the widget says of the path: it can depend on other values of the form.
 * @param choice Which paths the user may choose now; read again when what it reads changes.
 * @param data The live data.
 * @param openedOf Gives what the path was when the form opened: it can stay without data.
 * @example pathRules(config.paths.numericPath, valueOf => valueOf(config.paths.numericPath), () => choice(), data, () => ({ path: saved.path, canWait: true }))
 */
export function pathRules(
  path: SchemaPathTree<PathSettings>, specOf: (valueOf: ValueOf) => PathSpec, choice: () => PathChoice, data: DataService,
  openedOf: (valueOf: ValueOf) => OpenedPath | undefined
): void {
  validate(path.path, ({ valueOf }) => pathError(data, valueOf(path.path), specOf(valueOf), choice(), openedOf(valueOf)));

  const unit = path.convertUnitTo as SchemaPath<string>;
  required(path.sampleTime, { message: 'Sample Time is required.', when: ({ valueOf }) => !specOf(valueOf).zonesOnlyPaths });
  required(unit, { message: 'Display Format is required.', when: ({ valueOf }) => hasUnitChoice(specOf(valueOf)) });
  for (const setting of [path.source, path.sampleTime, unit] as SchemaPath<unknown>[]) {
    disabled(setting, {
      // The path's own rule has already looked it up among the published ones.
      when: ({ valueOf, stateOf }) => stateOf(path.path).invalid() || hasNoData(data, valueOf(path.path))
    });
  }
}
