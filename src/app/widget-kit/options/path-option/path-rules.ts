import { disabled, required, validate, type FieldContext, type SchemaPath, type SchemaPathTree } from '@angular/forms/signals';
import type { DataService } from '../../../core/data/data.service';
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

/** Whether a path is one of `suitablePaths()`. */
export function isSuitable(data: DataService, path: string, spec: PathSpec, ownOnly: boolean): boolean {
  return suitablePaths(data, spec, ownOnly).some(item => item.path === path);
}

/** Whether the path chosen, if any, is one the user may choose. */
function isAllowed(data: DataService, path: string | null, spec: PathSpec, choice: PathChoice): boolean {
  if (!choice.publishedOnly) return true;
  if (!path) return spec.pathRequired === false;
  return isSuitable(data, path, spec, choice.ownOnly);
}

/** Whether there is data at the path chosen: its source, unit and sample time can then be set. */
function hasData(data: DataService, path: string | null, spec: PathSpec, choice: PathChoice): boolean {
  return !!path && isAllowed(data, path, spec, choice) && data.getPathObject(path) !== null;
}

/**
 * The sources to choose from: `default` when the path has only one.
 *
 * @param data The live data.
 * @param path The Signal K path.
 * @returns The sources; none for a path without data.
 * @example sourcesOf(data, 'self.navigation.speedOverGround') // ['default']
 */
export function sourcesOf(data: DataService, path: string | null): string[] {
  const sources = Object.keys((path && data.getPathObject(path)?.sources) || {});
  return sources.length === 1 ? ['default'] : sources;
}

/** Whether the display unit of the path is the user's to choose. */
export function hasUnitChoice(spec: PathSpec): boolean {
  return spec.pathType === 'number' && spec.showConvertUnitTo !== false && !spec.zonesOnlyPaths;
}

/** The settings of a path without data: it has neither source nor unit. */
function withoutData<P extends PathSettings>(path: P, spec: PathSpec): P {
  return { ...path, source: '', ...(hasUnit(path, spec) && { convertUnitTo: '' }) };
}

/** Whether the path has a display unit, that the user chooses or not. */
function hasUnit(path: PathSettings, spec: PathSpec): boolean {
  return spec.pathType === 'number' && 'convertUnitTo' in path;
}

/**
 * The settings of a saved path, ready to edit. It keeps its source if that is still a choice: with several sources, `default`
 * is not one, so the user must pick one. A path saved without a sample time gets one.
 *
 * @param path The path's settings.
 * @param spec What the widget says of the path.
 * @param choice Which paths the user may choose.
 * @param data The live data.
 * @returns The settings to edit.
 * @example field().value.update(path => openPath(path, spec, choice, data))
 */
export function openPath<P extends PathSettings>(path: P, spec: PathSpec, choice: PathChoice, data: DataService): P {
  const saved = { ...path, sampleTime: path.sampleTime ?? 500 };
  if (!hasData(data, path.path, spec, choice)) return withoutData(saved, spec);
  const isDefault = path.source === 'default';
  const count = sourcesOf(data, path.path).length;
  if (count === 1) return { ...saved, source: isDefault ? 'default' : '' };
  return count > 1 && isDefault ? { ...saved, source: null } : saved;
}

/**
 * The settings of a path that the user has just chosen: with its own unit, and its source when it has only one.
 *
 * @param path The path's settings, the path chosen in them.
 * @param spec What the widget says of the path.
 * @param choice Which paths the user may choose.
 * @param data The live data.
 * @param units Gives the path's unit.
 * @returns The settings to edit.
 * @example field().value.set(choosePath(path, spec, choice, data, units))
 */
export function choosePath<P extends PathSettings>(path: P, spec: PathSpec, choice: PathChoice, data: DataService, units: UnitsService): P {
  if (!hasData(data, path.path, spec, choice)) return withoutData(path, spec);
  const count = sourcesOf(data, path.path).length;
  let source = path.source;
  if (count === 1) source = 'default';
  // To choose: not '', which says that the path has no data.
  else if (count > 1 && (source === 'default' || source === '')) source = null;
  return { ...path, source, ...(hasUnit(path, spec) && { convertUnitTo: units.getConversionsForPath(path.path as string).base }) };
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
 * @example pathRules(config.paths.numericPath, valueOf => valueOf(config.paths.numericPath), () => choice(), data)
 */
export function pathRules(path: SchemaPathTree<PathSettings>, specOf: (valueOf: ValueOf) => PathSpec, choice: () => PathChoice, data: DataService): void {
  validate(path.path, ({ valueOf }) => {
    const chosen = valueOf(path.path);
    const spec = specOf(valueOf);
    if (isAllowed(data, chosen, spec, choice())) return undefined;
    return chosen ? unknownPath() : missingPath(spec);
  });

  const unit = path.convertUnitTo as SchemaPath<string>;
  required(path.source, { message: 'Source is required.' });
  required(path.sampleTime, { message: 'Sample Time is required.', when: ({ valueOf }) => !specOf(valueOf).zonesOnlyPaths });
  required(unit, { message: 'Display Format is required.', when: ({ valueOf }) => hasUnitChoice(specOf(valueOf)) });
  for (const setting of [path.source, path.sampleTime, unit] as SchemaPath<unknown>[]) {
    disabled(setting, {
      // The path's own rule has already looked it up among the published ones.
      when: ({ valueOf, stateOf }) => stateOf(path.path).invalid() || !data.getPathObject(valueOf(path.path) ?? '')
    });
  }
}
