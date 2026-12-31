import type { WidgetConfigFile } from '../../../core/widget/widget-definition';
import { standardOptions } from './standard-options';

/**
 * Whether the options form of a widget has anything to show: an option of its own, a standard option (label, colour…)
 * or a path the user sets.
 *
 * @param widget The widget's `.config.ts`.
 * @returns False for a widget with nothing to set.
 * @example hasOptions(anchorAlarm) // false: its double tap says so instead of opening an empty form
 */
export function hasOptions(widget: WidgetConfigFile): boolean {
  return !!widget.OPTIONS?.length
    || standardOptions(widget.DEFAULT_CONFIG, widget.OPTIONS ?? []).length > 0
    || Object.values(widget.PATHS ?? {}).some(path => path.path === undefined);
}
