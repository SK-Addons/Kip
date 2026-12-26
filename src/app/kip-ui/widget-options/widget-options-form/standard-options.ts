import type { WidgetConfig } from '../../../core/widget/widget-config';
import type { StandardKey, WidgetOption } from '../../../core/widget/widget-options';

/** The options KIP gives every widget, in their order at the top of the Display tab. Restrict to own vessel goes with the paths. */
const STANDARD_OPTIONS: readonly (WidgetOption & { key: Exclude<StandardKey, 'filterSelfPaths'> })[] = [
  { kind: 'text', key: 'displayName', label: 'Widget Label', wide: true },
  { kind: 'toggle', key: 'showLabel', label: 'Show Label' },
  { kind: 'color', key: 'color', label: 'Color' },
  { kind: 'toggle', key: 'ignoreZones', label: 'Ignore Zones configuration' }
];

/**
 * The standard options of a widget: those whose key its `DEFAULT_CONFIG` has. A key saved in an older config does not count.
 *
 * @param defaults The widget's `DEFAULT_CONFIG`.
 * @returns Its standard options, in the order of the dialog.
 * @example standardOptions({ displayName: 'Depth', color: 'contrast' }) // Widget Label, Color
 */
export function standardOptions(defaults: WidgetConfig): WidgetOption[] {
  return STANDARD_OPTIONS.filter(option => option.key in defaults);
}
