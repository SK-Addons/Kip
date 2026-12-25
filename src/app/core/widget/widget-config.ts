import { computed, inject, type Signal } from '@angular/core';
import type { IWidgetPath } from '../interfaces/widgets-interface';
import type { TScaleType } from '../interfaces/signalk-interfaces';
import { WidgetRuntimeDirective } from './widget-runtime.directive';

/**
 * What KIP itself reads of a widget's config. The rest of the config belongs to the widget: its type comes from its
 * `DEFAULT_CONFIG` (`ConfigOf`). Add a key here only when code outside the widgets reads it.
 */
export interface WidgetConfig {
  /** The keys of the widget. */
  [key: string]: unknown;
  /** The name shown on the widget. The path chosen can give it. */
  displayName?: string;
  /** The name of its colour, for the title and the units. */
  color?: string;
  /** The widget does not colour its values by the zones of their paths. */
  ignoreZones?: boolean;
  /** The range of its scale. The path chosen can give it. */
  displayScale?: { lower?: number; upper?: number; type: TScaleType; power?: number };
  /** Its paths, by the key it observes them with. The paths of a list the user fills are in its items (`ListOption`). */
  paths?: Record<string, IWidgetPath>;
  /** The user chooses among the paths of the own vessel only. */
  filterSelfPaths?: boolean;
  /** Whether the KIP plugin records the numeric paths of the widget. It does when this is not set. */
  supportAutomaticHistoricalSeries?: boolean;
  /** The dataset of a chart, that KIP records. */
  datachartPath?: string | null;
  datachartSource?: string | null;
  convertUnitTo?: string | null;
  timeScale?: string;
  period?: number;
  /** Whether the Numeric widget shows its mini-chart, so that KIP records its dataset. */
  showMiniChart?: boolean;
}

/**
 * The type of a widget's config, from its `DEFAULT_CONFIG`. A value that can also be empty or that is one of a few words
 * says so there: `null as number | null`, `'dial' as Layout`.
 *
 * @example export type EngineConfig = ConfigOf<typeof DEFAULT_CONFIG>;
 */
export type ConfigOf<D> = {
  [K in keyof D]: K extends 'paths' ? Record<keyof D[K], IWidgetPath>
    // The keys KIP reads keep the literal type of their default (`false`, `'linear'`): widen them.
    : K extends 'displayScale' ? NonNullable<WidgetConfig['displayScale']>
    : D[K] extends boolean ? boolean
    : D[K]
};

/**
 * The config of a widget as the user set it, with its own type. To call in the widget's component.
 *
 * @param defaults The widget's `DEFAULT_CONFIG`.
 * @returns The config, with the default of each key that was not saved.
 * @example
 * private readonly config = widgetConfig(DEFAULT_CONFIG);
 * protected readonly layout = computed(() => this.config().layout);
 */
export function widgetConfig<D extends object>(defaults: D): Signal<ConfigOf<D>> {
  const { options } = inject(WidgetRuntimeDirective);
  return computed(() => (options() ?? defaults) as ConfigOf<D>);
}
