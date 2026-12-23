import type { TValidSkUnits } from '../data/units.service';
import type { WidgetConfig } from '../widget/widget-config';
import type { IElectricalCardModeConfig } from '../contracts/electrical-topology-card.contract';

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

/**
 * Array of Signal K data path configuration.
 *
 * @export
 * @interface IPathArray
 */
export type IPathArray = Record<
  /** Key string use to name/identify the path IWidgetPath object. Used for Observable setup */
  string,
  IWidgetPath
>;

export type BmsBankConnectionMode = 'parallel' | 'series';

export interface ElectricalGroupConfig {
  id: string;
  name: string;
  memberIds?: string[];
  batteryIds?: string[];
  connectionMode: BmsBankConnectionMode;
}

export interface ElectricalCardModeConfig {
  displayMode?: IElectricalCardModeConfig['displayMode'];
  metrics: IElectricalCardModeConfig['metrics'];
}

/**
 * A device selected in a device widget, by its id under the family root. Its data comes from the
 * widget's one source (see docs/architecture.md, Widgets, Sources). KIP 4.8 saved `{ id, source, key }`:
 * the config upgrade to v13 reduces those to `{ id }`.
 */
export interface ElectricalTrackedDevice {
  id: string;
}

export interface ElectricalFamilyConfig<TOptions = Record<string, never>> {
  trackedDevices?: ElectricalTrackedDevice[];
  groups?: ElectricalGroupConfig[];
  optionsById: Record<string, TOptions>;
  cardMode?: ElectricalCardModeConfig;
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
 * Defines all possible properties for data paths. Combines both
 * KIP and Signal K path features. Used for widget configuration, UI, and data binding.
 *
 * @example
 * ```typescript
 * // As part of a widget config object:
 * const widgetConfig: WidgetConfig = {
 *   paths: {
 *     main: {
 *       description: 'Apparent Wind Angle',
 *       path: 'self.environment.wind.angleApparent',
 *       source: null,
 *       pathType: 'number',
 *       isPathConfigurable: true,
 *       sampleTime: 1000
 *     },
 *     hidden: {
 *       description: 'Hidden Path',
 *       path: 'self.hidden.path',
 *       source: null,
 *       pathType: 'number',
 *       isPathConfigurable: false, // Not shown in UI or validated
 *       sampleTime: 1000
 *     }
 *   }
 * };
 * ```
 *
 * Notes:
 * - Only paths with isPathConfigurable: true are included in the widget configuration UI and form validation logic.
 * - Paths with isPathConfigurable: false are hidden from the UI and excluded from validation, allowing for hardcoded or system paths.
 * - See also: {@link TWidgetPathType}, {@link TValidSkUnits}, and unit conversion docs in units.service.
 *
 * @export
 * @interface IWidgetPath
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
  /**
   * Used to hide the path configuration from the Widget Options UI and exclude it from form validation.
   * Setting this property to `false` prevents users from seeing and changing the path in the UI,
   * and ensures the path is not included in the configuration form or its validation logic.
   * Use this to hardcode a path configuration or for system/hidden paths.
   *
   * Example:
   *   isPathConfigurable: false // Path is hidden and not user-editable
   */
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
  /**
   * Show or hide the path form's Format dropdown control bound to convertUnitTo
   * path property in Widget Options UI.
   *
   * Setting this property to "false" prevents users from seeing
   * and changing the Format for the path's values. Use this to hardcode a
   * format configuration.
   */
  showConvertUnitTo?: boolean;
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
