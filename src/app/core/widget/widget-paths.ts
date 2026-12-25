import { cloneDeep, merge } from 'lodash-es';
import type { IWidgetPath } from '../interfaces/widgets-interface';
import type { WidgetConfig } from './widget-config';
import type { WidgetConfigFile } from './widget-definition';
import type { PathSettings, PathSpec } from './widget-options';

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
}

/** The paths of a widget, by the key it observes them with. */
export type WidgetPaths = Readonly<Record<string, PathDescription>>;

const SETTING_KEYS = ['path', 'source', 'sampleTime', 'convertUnitTo'] as const satisfies readonly (keyof PathSettings)[];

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
  const config: WidgetConfig = merge(cloneDeep(widget?.DEFAULT_CONFIG ?? {}), cloneDeep(saved ?? {}));
  if (!widget?.PATHS) return config;
  const paths = Object.fromEntries(Object.entries(widget.PATHS).map(([key, path]) => [key, describedPath(path, config.paths?.[key])]));
  return { ...config, paths };
}

function describedPath(path: PathDescription, saved: Partial<IWidgetPath> | undefined): IWidgetPath {
  const fixed = isFixed(path);
  return {
    ...(fixed ? {} : settingsOf(saved)),
    ...path,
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
    const { convertUnitTo, ...others } = settingsOf(settings);
    paths[key] = { ...others, ...(path.convertUnitTo === undefined && convertUnitTo !== undefined && { convertUnitTo }) } as PathSettings;
  }
  const saved: WidgetConfig = { ...config, paths };
  if (!Object.keys(paths).length) delete saved.paths;
  return saved;
}

function settingsOf(path: Partial<IWidgetPath> | undefined): Partial<PathSettings> {
  return Object.fromEntries(SETTING_KEYS.filter(key => path?.[key] !== undefined).map(key => [key, path![key]]));
}
