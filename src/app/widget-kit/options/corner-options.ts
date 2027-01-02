import type { OptionGroup, OptionTab } from '../../core/widget/widget-options';
import type { CornerPlace, CornerSize } from '../gauges/corner-readout';

/** What a corner can show. With `units`, `value` is the key of its path, whose unit the user chooses in that group. */
export interface CornerChoice {
  value: string;
  label: string;
  units?: string;
}

/** What a widget with corner readouts has in its config. */
export interface CornersConfig {
  cornerSize: CornerSize;
  corners: Record<CornerPlace, { readout: string; ignoreZones?: boolean }>;
}

const SIZES: readonly { value: CornerSize; label: string }[] = [
  { value: 'small', label: 'Small' },
  { value: 'medium', label: 'Medium' },
  { value: 'large', label: 'Large' }
];

/**
 * The Corner Readouts tab, for a dial with `<corner-readout>`: one size for all, then what each corner shows, in which
 * unit, and whether it follows the zones.
 *
 * @param readouts What a corner can show, besides nothing (`none`).
 * @param hasZones The corners take the colour of the zones: each has an Ignore Zones option.
 * @returns The tab, for the `OPTIONS` of the widget.
 * @example cornersTab<WindsteerConfig>(READOUTS, true)
 */
export function cornersTab<C extends CornersConfig>(readouts: readonly CornerChoice[], hasZones: boolean): OptionTab<C> {
  const section = (corner: CornerPlace, label: string): OptionGroup<CornersConfig> => {
    const shows = (config: CornersConfig): string => config.corners[corner].readout;
    return {
      kind: 'group', label, half: true, options: [
        { kind: 'select', key: `corners.${corner}.readout`, label: 'Readout', choices: [{ value: 'none', label: 'None' }, ...readouts.map(({ value, label }) => ({ value, label }))] },
        ...readouts.flatMap(({ value, units }) => units ? [{
          kind: 'unit', key: `paths.${value}.convertUnitTo`, label: 'Unit', group: units, shownWhen: (config: CornersConfig) => shows(config) === value
        }] : []),
        ...(hasZones ? [{
          kind: 'toggle', key: `corners.${corner}.ignoreZones`, label: 'Ignore Zones configuration', shownWhen: (config: CornersConfig) => shows(config) !== 'none'
        }] : [])
      ]
    } as OptionGroup<CornersConfig>;
  };
  // The keys of the paths are those of the widget, which this does not know.
  return {
    kind: 'tab', label: 'Corner Readouts', options: [
      { kind: 'group', label: 'All Corners', options: [{ kind: 'select', key: 'cornerSize', label: 'Size', choices: SIZES }] },
      section('topLeft', 'Top Left'),
      section('topRight', 'Top Right'),
      section('bottomLeft', 'Bottom Left'),
      section('bottomRight', 'Bottom Right')
    ]
  } satisfies OptionTab<CornersConfig> as unknown as OptionTab<C>;
}
