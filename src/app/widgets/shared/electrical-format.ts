import type { ITheme } from '../../core/services/app-service';
import type { UnitsService } from '../../core/services/units.service';
import { dimColor } from '../../core/utils/themeColors.utils';
import type { IControlColors } from './control-colors';

/**
 * A temperature already converted to the user's display unit (KIP's Temperature default), with
 * that unit's symbol: '21.5 °C', '70 °F', '294.6 K'. Empty when there is no reading.
 */
export function formatTemperature(units: UnitsService, value: number | null | undefined, decimals: number): string {
  if (value == null || !Number.isFinite(value)) return '';
  return `${value.toFixed(decimals)} ${units.getSymbol(units.getDefaults().Temperature)}`;
}

/**
 * Colour of a reading's unit, one tone below the reading: the widget palette's dim shade while
 * the reading is in the widget colour, else the dim shade of its zone colour.
 */
export function unitColor(color: string, widget: IControlColors, theme: ITheme | null): string {
  return color === widget.color ? widget.dim : dimColor(color, theme);
}
