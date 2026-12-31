import type { WidgetConfig } from '../../../core/widget/widget-config';
import type { StandardKey, WidgetOption, WidgetOptions } from '../../../core/widget/widget-options';

/** The options KIP gives every widget, in their order in the Appearance section. Restrict to own vessel goes with the paths. */
const STANDARD_OPTIONS: readonly (WidgetOption & { key: Exclude<StandardKey, 'filterSelfPaths'> })[] = [
  { kind: 'text', key: 'title', label: 'Title', wide: true },
  { kind: 'toggle', key: 'showTitle', label: 'Show Title' },
  { kind: 'color', key: 'color', label: 'Color' },
  { kind: 'toggle', key: 'ignoreZones', label: 'Ignore Zones configuration' }
];

/**
 * The standard options of a widget: those whose key its `DEFAULT_CONFIG` has. A key saved in an older config does not count.
 *
 * @param defaults The widget's `DEFAULT_CONFIG`.
 * @param options Its `OPTIONS`. Ignore Zones takes a whole row above the ones it adds to Appearance.
 * @returns Its standard options, in the order of the dialog.
 * @example standardOptions({ title: 'Depth', color: 'contrast' }, []) // Title, Color
 */
export function standardOptions(defaults: WidgetConfig, options: WidgetOptions): WidgetOption[] {
  const followed = options.some(option => option.kind === 'group' && option.section === 'appearance');
  return STANDARD_OPTIONS.filter(option => option.key in defaults)
    .map(option => followed && option.key === 'ignoreZones' ? { ...option, wide: true } : option);
}
