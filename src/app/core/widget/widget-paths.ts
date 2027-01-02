import { merge, omit, pick, pickBy } from 'lodash-es';
import type { IWidgetPath } from '../interfaces/widgets-interface';
import type { WidgetConfig } from './widget-config';
import type { WidgetConfigFile } from './widget-definition';
import { type PathSettings, type PathSpec, withListPaths } from './widget-options';

/**
 * What a widget says of one of its paths, in the `PATHS` of its `.config.ts`. It is code: never saved, and it wins over a
 * saved config. A path it gives (`path`, with its `source` and `sampleTime`) is the code's: the options dialog does not show
 * it, and the config does not hold it. A unit it gives (`convertUnitTo`) is the code's too: the user does not choose it.
 *
 * @example
 * export const PATHS = {
 *   numericPath: { description: 'Numeric Data', pathType: 'number', showPathSkUnitsFilter: true },
 *   rollPath: { description: 'Roll', pathType: 'number', path: 'self.navigation.attitude.roll', source: 'default', sampleTime: 1000, convertUnitTo: 'deg' }
 * } satisfies WidgetPaths;
 */
export interface PathDescription extends Omit<PathSpec, 'showConvertUnitTo'>, Partial<PathSettings> {
  /** Its title in the options dialog. */
  description: string;
  /** The widget gets no `null` before the first value, so it draws no placeholder first. */
  suppressBootstrapNull?: boolean;
  /**
   * For a path the user sets: the ones to suggest when the widget is added, the best first. The first that has a value is
   * taken, instead of the one of `DEFAULT_CONFIG`. A widget already there keeps its path.
   */
  suggestedPaths?: readonly string[];
  /** For a path of the code: what to do when it has no data. Data shows it under the path, as the user cannot choose another. */
  noDataHint?: string;
}

/** The paths of a widget, by the key it observes them with. */
export type WidgetPaths = Readonly<Record<string, PathDescription>>;

/** What the user sets of a path, the rest being the widget's. */
export const SETTING_KEYS = ['path', 'source', 'sampleTime', 'convertUnitTo'] as const satisfies readonly (keyof PathSettings)[];

/** Whether the code sets the path, and not the user. */
function isFixed(path: PathDescription): boolean {
  return path.path !== undefined;
}

/**
 * The config a widget works with: its saved config over its `DEFAULT_CONFIG`, and each path described by its `PATHS`.
 * The paths that `PATHS` does not name are left out. Not to be saved: `savedConfig()` gives what is.
 *
 * @param widget The widget's `.config.ts`; without one, a copy of the saved config.
 * @param saved The config as saved, or as the user just set it.
 * @returns A new config.
 * @example const config = resolvedConfig(numeric, { paths: { numericPath: { path: 'self.navigation.speedOverGround' } } });
 */
export function resolvedConfig(widget: WidgetConfigFile | undefined, saved: WidgetConfig | undefined): WidgetConfig {
  // `merge` copies what it takes from both: neither is changed, nor shared with the result.
  const config: WidgetConfig = merge({}, widget?.DEFAULT_CONFIG, saved);
  if (!widget?.PATHS) return config;
  const paths = Object.fromEntries(Object.entries(widget.PATHS).map(([key, path]) => [key, describedPath(path, config.paths?.[key])]));
  return { ...config, paths };
}

function describedPath(path: PathDescription, saved: Partial<IWidgetPath> | undefined): IWidgetPath {
  const fixed = isFixed(path);
  return {
    ...(fixed ? {} : settingsOf(saved)),
    ...omit(path, 'suggestedPaths', 'noDataHint'),
    isPathConfigurable: !fixed,
    ...(path.convertUnitTo !== undefined && { showConvertUnitTo: false })
  } as IWidgetPath;
}

/**
 * What of a config is saved: each path the user sets, with only the settings the user chooses. The paths and units of the
 * code are left out, and so is what `PATHS` says of a path.
 *
 * @param widget The widget's `.config.ts`; without `PATHS`, the config is saved as it is.
 * @param config The config, as `resolvedConfig()` gives it or as the options dialog saves it.
 * @returns A new config, without `paths` when the user sets none; the same one when the widget has no `PATHS`.
 * @example dashboard.save(savedConfig(numeric, runtime.options()))
 */
export function savedConfig(widget: WidgetConfigFile | undefined, config: WidgetConfig): WidgetConfig {
  if (!widget?.PATHS) return config;
  const paths: Record<string, PathSettings> = {};
  for (const [key, path] of Object.entries(widget.PATHS)) {
    const settings = config.paths?.[key];
    if (isFixed(path) || !settings) continue;
    const kept = settingsOf(settings);
    if (path.convertUnitTo !== undefined) delete kept.convertUnitTo;
    paths[key] = kept as PathSettings;
  }
  const saved: WidgetConfig = { ...config, paths };
  if (!Object.keys(paths).length) delete saved.paths;
  return saved;
}

/**
 * The config of a widget being added, with the best path that the boat has where the widget suggests several
 * (`suggestedPaths`).
 *
 * @param widget The widget's `.config.ts`.
 * @param config Its config, as `resolvedConfig()` gives it.
 * @param hasValue Whether a path has a value now.
 * @returns A new config.
 * @example withSuggestedPaths(racesteer, resolvedConfig(racesteer, undefined), path => data.hasValueNow(path))
 */
export function withSuggestedPaths(widget: WidgetConfigFile | undefined, config: WidgetConfig, hasValue: (path: string) => boolean): WidgetConfig {
  const paths = { ...config.paths };
  for (const [key, { suggestedPaths }] of Object.entries<PathDescription>(widget?.PATHS ?? {})) {
    const best = suggestedPaths?.find(hasValue);
    if (best && paths[key]) paths[key] = { ...paths[key], path: best };
  }
  return { ...config, paths };
}

function settingsOf(path: Partial<IWidgetPath> | undefined): Partial<PathSettings> {
  return pickBy(pick(path, SETTING_KEYS), value => value !== undefined);
}

/**
 * The config whose paths a widget follows for live data and history: `resolvedConfig()`, with the paths of its lists
 * (`withListPaths()`). Not to be saved.
 *
 * @param widget The widget's `.config.ts`.
 * @param saved The config as saved.
 * @returns A new config.
 * @example streams.applyDataConfigDiff(followedConfig(switchPanel, widget.config));
 */
export function followedConfig(widget: WidgetConfigFile | undefined, saved: WidgetConfig | undefined): WidgetConfig {
  return withListPaths(resolvedConfig(widget, saved), widget?.OPTIONS);
}
