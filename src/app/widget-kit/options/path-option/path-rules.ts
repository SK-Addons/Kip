import { disabled, required, validate, type SchemaPath, type SchemaPathTree } from '@angular/forms/signals';
import type { DataService } from '../../../core/data/data.service';
import type { UnitsService } from '../../../core/data/units.service';
import type { IPathMetaData } from '../../../core/interfaces/app-interfaces';
import type { IWidgetPath } from '../../../core/interfaces/widgets-interface';

/** Which paths the user may choose. */
export interface PathChoice {
  /** Only paths of the user's own vessel. */
  ownOnly: boolean;
  /** Only paths that the server publishes; false when the user turned path validation off. */
  publishedOnly: boolean;
}

/**
 * The published paths that suit a path of a widget: of its type, with zones or a PUT handler when it needs them.
 *
 * @param data The live data.
 * @param path The path's config.
 * @param ownOnly Only the paths of the user's own vessel.
 * @returns The paths, with their metadata.
 * @example suitablePaths(data, path, true).map(item => item.path)
 */
export function suitablePaths(data: DataService, path: IWidgetPath, ownOnly: boolean): IPathMetaData[] {
  return data.getPathsAndMetaByType(path.pathType as string, path.supportsPut ?? false, path.zonesOnlyPaths ?? false, ownOnly);
}

/** Whether the path chosen, if any, is one the user may choose. */
function isAllowed(data: DataService, path: IWidgetPath, choice: PathChoice): boolean {
  if (!choice.publishedOnly) return true;
  if (!path.path) return path.pathRequired === false;
  return suitablePaths(data, path, choice.ownOnly).some(item => item.path === path.path);
}

/** Whether there is data at the path chosen: its source, unit and sample time can then be set. */
function hasData(data: DataService, path: IWidgetPath, choice: PathChoice): boolean {
  return !!path.path && isAllowed(data, path, choice) && data.getPathObject(path.path) !== null;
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
export function hasUnitChoice(path: IWidgetPath): boolean {
  return path.pathType === 'number' && path.showConvertUnitTo !== false && !path.zonesOnlyPaths;
}

/** The config of a path without data: it has neither source nor unit. */
function withoutData(path: IWidgetPath): IWidgetPath {
  return { ...path, source: '', ...(path.pathType === 'number' && { convertUnitTo: '' }) };
}

/**
 * A saved path's config, ready to edit. It keeps its source if that is still a choice: with several sources, `default`
 * is not one, so the user must pick one. A path saved without a sample time gets one.
 *
 * @param path The path's config.
 * @param choice Which paths the user may choose.
 * @param data The live data.
 * @returns The config to edit.
 * @example field().value.update(path => openPath(path, choice, data))
 */
export function openPath(path: IWidgetPath, choice: PathChoice, data: DataService): IWidgetPath {
  const saved = { ...path, sampleTime: path.sampleTime ?? 500 };
  if (!hasData(data, path, choice)) return withoutData(saved);
  const isDefault = path.source === 'default';
  const count = sourcesOf(data, path.path).length;
  if (count === 1) return { ...saved, source: isDefault ? 'default' : '' };
  return count > 1 && isDefault ? { ...saved, source: null } : saved;
}

/**
 * The config of a path that the user has just chosen: with its own unit, and its source when it has only one.
 *
 * @param path The path's config, the path chosen in it.
 * @param choice Which paths the user may choose.
 * @param data The live data.
 * @param units Gives the path's unit.
 * @returns The config to edit.
 * @example field().value.set(choosePath(path, choice, data, units))
 */
export function choosePath(path: IWidgetPath, choice: PathChoice, data: DataService, units: UnitsService): IWidgetPath {
  if (!hasData(data, path, choice)) return withoutData(path);
  const count = sourcesOf(data, path.path).length;
  let source = path.source;
  if (count === 1) source = 'default';
  else if (count > 1 && source === 'default') source = null;
  return { ...path, source, ...(path.pathType === 'number' && { convertUnitTo: units.getConversionsForPath(path.path as string).base }) };
}

/**
 * The rules of a path that the user can configure. To call in the form's schema.
 *
 * @param path The path in the schema.
 * @param choice Which paths the user may choose now; read again when what it reads changes.
 * @param data The live data.
 * @example pathRules(config.paths.numericPath, () => choice(), data)
 */
export function pathRules(path: SchemaPathTree<IWidgetPath>, choice: () => PathChoice, data: DataService): void {
  validate(path.path, ({ valueOf }) => isAllowed(data, valueOf(path), choice())
    ? undefined
    : { kind: 'requireMatch', message: 'Path not recognized. Please enter a path from the server\'s published list.' });

  const unit = path.convertUnitTo as SchemaPath<string>;
  required(path.source, { message: 'Data Source is required.' });
  required(path.sampleTime, { message: 'Sample Time is required.', when: ({ valueOf }) => !valueOf(path).zonesOnlyPaths });
  required(unit, { message: 'Display Format is required.', when: ({ valueOf }) => hasUnitChoice(valueOf(path)) });
  for (const setting of [path.source, path.sampleTime, unit] as SchemaPath<unknown>[]) {
    disabled(setting, {
      // The path's own rule has already looked it up among the published ones.
      when: ({ valueOf, stateOf }) => stateOf(path.path).invalid() || !data.getPathObject(valueOf(path.path) ?? '')
    });
  }
}
