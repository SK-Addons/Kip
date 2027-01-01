import type { TValidSkUnits } from '../data/units.service';
import type { WidgetConfig } from '../widget/widget-config';

/**
 * What the widgets and KIP share: a widget on a dashboard, its paths, its devices. The options of one widget are in its
 * folder, and what KIP reads of a config is `WidgetConfig` (`core/widget/widget-config.ts`).
 *
 * Contracts shared by the app and the plugin are in `core/contracts`.
 */

/**
 * Allowed path types for Signal K data paths.
 * - 'number'
 * - 'string'
 * - 'boolean'
 * - 'Date'
 * - null
 */
export type TWidgetPathType = 'number' | 'string' | 'boolean' | 'Date' | 'multiple' | null;

/**
 * This interface defines possible Widget properties.
 *
 * @export
 * @interface IWidget
 */
export interface IWidget {
  /** The Widget's unique identifier */
  uuid: string;
   /** The Widget's type. Value are defined in widget-list.service */
  type: string;
   /** The Widget's configuration Object */
  config: WidgetConfig;
}

export type BmsBankConnectionMode = 'parallel' | 'series';

export interface ElectricalGroupConfig {
  id: string;
  name: string;
  memberIds?: string[];
  batteryIds?: string[];
  connectionMode: BmsBankConnectionMode;
}

/**
 * A device selected in a device widget, by its id under the family root. Its data comes from the
 * widget's one source (see docs/architecture.md, Widgets, Sources). KIP 4.8 saved `{ id, source, key }`:
 * the config upgrade to v13 reduces those to `{ id }`.
 */
export interface ElectricalTrackedDevice {
  id: string;
}

/**
 * IDataHighlight interface
 *
 * This interface represents a highlight zone on a gauge. Each highlight zone is
 * defined by a starting point, an ending point, and a color. Zones definitions
 * are defined in Signal K as part of metadata.
 *
 * @property from - The starting point of the highlight zone.
 * @property to - The ending point of the highlight zone.
 * @property color - The color of the highlight zone.
 */
export interface IDataHighlight {
  from: number;
  to: number;
  color: string;
}

/**
 * A path of a widget as it works with it: what the user sets (`path`, `source`, `sampleTime`, `convertUnitTo`) and what the
 * widget says of it in its `PATHS` (`PathDescription`, `core/widget/widget-paths.ts`). `resolvedConfig()` builds it; a
 * saved config holds only the user's part. See also: {@link TWidgetPathType}, {@link TValidSkUnits}, and unit conversion
 * docs in units.service.
 */
export interface IWidgetPath {
  /** Required: Path description label used in the Widget settings UI */
  description: string | null | '';
  /**
   * Required: Signal K path (ie. self.environment.wind.angleTrueWater) of the data to be received or null value.
   * See KIP's Data Browser or Signal K's Data Browser UI to identify possible available paths.
   * NOTE: Not all setups will have the same paths. Path availability depends on network components and Signal K configuration that exists on each vessel.
   */
  path: string | null;
  /**
   * Required: Enforce a preferred Signal K "data" Source for the path when/if multiple Sources are available (ie. the vessel has multiple depth thru hulls, wind vanes, engines, fuel tanks, etc.).
   * Use null value to use Signal K's default Source configuration. Source defaults and priorities are configured in Signal K.
   */
  source: string | null;
  /**
   * Required: Used by the Widget Options UI to filter the list of Signal K paths the user can select from.
   * Allowed values are defined in {@link TWidgetPathType}.
   * @see TWidgetPathType
   */
  pathType: TWidgetPathType;
  /** If true, only lists paths that have at least one metadata zones array item */
  zonesOnlyPaths?: boolean;
  /** Only lists paths that support PUT action. Defaults to false */
  supportsPut?: boolean;
  /** False for a path the code sets (its `PATHS` gives it): the options dialog does not show it, nor checks it. */
  isPathConfigurable: boolean;
  /**
   * Numeric path type filter to limit path search results based on SK Meta Units.
   * Allowed values are defined in {@link TValidSkUnits}.
   * Use 'unitless' for numeric paths with no meta units, or null to list all types of paths (no filter).
   * @see TValidSkUnits
   */
  pathSkUnitsFilter?: TValidSkUnits;
  /**
   * Show or hide the path form's filter dropdown control bound to
   * pathSkUnitsFilter path property visible in Widget Options UI.
   *
   * This filter is available to paths with number type values.
   */
  showPathSkUnitsFilter?: boolean;
  /**
   * Used in Widget Options UI and by observeDataStream() method to convert Signal K transmitted values to a specified format.
   * Allowed values are defined in {@link unitConversionFunctions}.
   * Also used as a source to identify conversion group.
   * Use null for no conversion.
   *
   * @see units.service unitConversionFunctions()
   */
  convertUnitTo?: string;
  /** False when the code sets the unit (its `PATHS` gives `convertUnitTo`), or for a path of a list item that has none to choose. */
  showConvertUnitTo?: boolean;
  /**
   * Optional, false by default. Which display units the options dialog offers for the path: with `true`, only those that give
   * a number, and not those that give a text, such as `45° 30.00' N` for a latitude or `2d 4:46:40` for a duration. Set it
   * when the widget draws the value (a needle, a bar, a curve): it cannot place a text on a scale. Leave it out when the
   * widget only writes the value. It changes neither the paths offered nor a unit already saved.
   */
  numericUnitsOnly?: boolean;
  /**
   * Required: Used to throttle/limit the path's Observer emitted values
   * frequency and reduce Angular change detection cycles. Configure according
   * to data type and human perception. Value in milliseconds.
   */
  sampleTime: number;
  /**
   * Optional: Suppress leading bootstrap `null` emissions until the first
   * non-null datapoint is observed for this subscription.
   *
   * This is intended for widgets that should not animate or repaint from a
   * placeholder/default value before the first real path value arrives.
   * Later `null` values still emit normally after the stream has received its
   * first non-null datapoint.
   */
  suppressBootstrapNull?: boolean;
  /**
   * Optional: Indicates if the path control must have a path value or not.
   * - If true: The control is valid if the path is either a valid (non-empty) path or empty (null or '').
   *   - If the path is set but not valid (malformed), the control is invalid.
   * - If false or undefined: The control behaves as usual (no additional validation).
   *
   * Example:
   *   pathRequired: true // Path must be valid or empty
   */
  pathRequired?: boolean;
}
