import { DataService } from './data.service';
import { inject, Service } from '@angular/core';
import Qty from 'js-quantities';

import { ConfigService } from '../config/config.service';
import { coordinateOf, type IUnit, type IUnitGroup, UNIT_GROUPS, unitOf } from './unit-list';

/** The units of Signal K that a widget can narrow its paths to. */
export type TValidSkUnits = 's' | 'Hz' | 'm3' | 'm3/s' | 'kg/s' | 'kg/m3' | 'deg' | 'rad' | 'rad/s' | 'A' | 'C' | 'V' | 'W' | 'VA' | 'VAR' | 'Nm' | 'J' | 'ohm' | 'm' | 'm/s' | 'm2' | 'K' | 'Pa' | 'kg' | 'ratio' | 'm/s2' | 'rad/s2' | 'N' | 'T' | 'Lux' | 'Pa/s' | 'Pa.s' | 'unitless' | null;

/** The units that a path can be shown in. */
export interface IConversionPathList {
  /** The one to start with: the user's default, else Signal K's own. */
  base: string;
  conversions: readonly IUnitGroup[];
  /** Signal K gives the path no unit: a conversion then takes its value as an SI one. */
  noUnit?: boolean;
}

/**
 * Interface for defaults Units per unit Groups to be applied
 */
export type IUnitDefaults = Record<string, string>;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type UnitConverter = (v: any) => any;

@Service({ autoProvided: false })
export class UnitsService {
  private data = inject(DataService);

  private readonly _defaultUnits = inject(ConfigService).settings.unitDefaults;

  private unitConversionFunctions: Record<string, UnitConverter> = {

    'unitless': function(v) { return v; },
    ' ': function(v) { return v; },
//  speed
    'knots': Qty.swiftConverter("m/s", "kn"),
    'kph': Qty.swiftConverter("m/s", "kph"),
    'm/s': function(v) { return v; },
    'mph': Qty.swiftConverter("m/s", "mph"),
// volume
    "liter": Qty.swiftConverter('m^3', 'liter'),
    "gallon": Qty.swiftConverter('m^3', 'gallon'),
    "m3": function(v) { return v; },
//  flow
    'm3/s': function(v) { return v; },
    'l/min': Qty.swiftConverter("m^3/s", "liter/minute"),
    'l/h': Qty.swiftConverter("m^3/s", "liter/hour"),
    'g/min': Qty.swiftConverter("m^3/s", "gallon/minute"),
    'g/h': Qty.swiftConverter("m^3/s", "gallon/hour"),
//  fuel consumption
    'm/m3': function(v) { return v; },
    'nm/l': Qty.swiftConverter('m/m^3', 'naut-mile/liter'),
    'nm/g': Qty.swiftConverter('m/m^3', 'naut-mile/gallon'),
    'km/l': Qty.swiftConverter('m/m^3', 'km/liter'),
    'mpg': Qty.swiftConverter('m/m^3', 'mile/gallon'),
//  energy consumption
    'm/J': function(v) { return v; },
    'nm/J': Qty.swiftConverter('m/J', 'naut-mile/J'),
    'km/J': Qty.swiftConverter('m/J', 'km/J'),
    'nm/kWh': Qty.swiftConverter('m/J', 'naut-mile/kWh'),
    'km/kWh': Qty.swiftConverter('m/J', 'km/kWh'),
//  temp
    "K": function(v) { return v; },
    "celsius": Qty.swiftConverter("tempK", "tempC"),
    "fahrenheit": Qty.swiftConverter("tempK", "tempF"),
//  length
    "m": function(v) { return v; },
    "mm": function(v) { return v*1000; },
    "fathom": Qty.swiftConverter('m', 'fathom'),
    "feet": Qty.swiftConverter('m', 'foot'),
    "inch": Qty.swiftConverter('m', 'in'),
    "km": Qty.swiftConverter('m', 'km'),
    "nm": Qty.swiftConverter('m', 'nmi'),
    "mi": Qty.swiftConverter('m', 'mi'),
//  Potential
    "V": function(v) { return v; },
    "mV": function(v) { return v*1000; },
//  Current
    "A": function(v) { return v; },
    "mA": function(v) { return v*1000; },
// charge
    "C": function(v) { return v; },
    "Ah": Qty.swiftConverter('C', 'Ah'),
// Power
    "W": function(v) { return v; },
    "mW": function(v) { return v*1000; },
// Energy
    "J": function(v) { return v; },
    "kWh": Qty.swiftConverter('J', 'kWh'),
// Resistance
    "ohm": function(v) { return v; },
    "kiloohm": function(v) { return v / 1000; },
//  pressure
    "Pa": function(v) { return v; },
    "bar": Qty.swiftConverter('Pa', 'bar'),
    "psi": Qty.swiftConverter('Pa', 'psi'),
    "mmHg": Qty.swiftConverter('Pa', 'mmHg'),
    "inHg": Qty.swiftConverter('Pa', 'inHg'),
    "hPa": Qty.swiftConverter('Pa', 'hPa'),
    "kPa": Qty.swiftConverter('Pa', 'kPa'),
    "mbar": Qty.swiftConverter('Pa', 'millibar'),
// Density - Description: Current outside air density
    "kg/m3": function(v) { return v; },
//  Time
    "s": function(v) { return v; },
    "Minutes": Qty.swiftConverter('s', 'minutes'),
    "Hours": Qty.swiftConverter('s', 'hours'),
    "Days": Qty.swiftConverter('s', 'days'),
    "D HH:MM:SS": function(v) {
      v = parseInt(v, 10);
      const isNegative = v < 0; // Check if the value is negative
      v = Math.abs(v); // Use the absolute value for calculations

      const days = Math.floor(v / 86400);
      const h = Math.floor((v % 86400) / 3600);
      const m = Math.floor((v % 3600) / 60);
      const s = Math.floor(v % 60);

      let result = (isNegative ? '-' : '');
      if (days > 0) {
        result += days + 'd ' + h.toString() + ':' + m.toString().padStart(2, '0') + ':' + s.toString().padStart(2, '0');
      } else {
        result += h.toString() + ':' +
                  m.toString().padStart(2, '0') + ':' +
                  s.toString().padStart(2, '0');
      }
      return result;
    },
//  angularVelocity
    "rad/s": function(v) { return v; },
    "deg/s": Qty.swiftConverter('rad/s', 'deg/s'),
    "deg/min": Qty.swiftConverter('rad/s', 'deg/min'),
//  frequency
    "rpm": function(v) { return v*60; },
    "Hz": function(v) { return v; },
    "KHz": function(v) { return v/1000; },
    "MHz": function(v) { return v/1000000; },
    "GHz": function(v) { return v/1000000000; },
//  angle
    "rad": function(v) { return v; },
    "deg": Qty.swiftConverter('rad', 'deg'),
    "grad": Qty.swiftConverter('rad', 'grad'),
//   ratio
    'percent': function(v) { return v * 100 },
    'percentraw': function(v) { return v },
    'ratio': function(v) { return v },
// Position Degrees lat/lon
    'pdeg': function(v) { return v; }, // Signal K uses degrees for lat/lon
    'latitudeMin': v => degreesMinutes(v, 'N', 'S'),
    'latitudeSec': v => degreesMinutesSeconds(v, 'N', 'S'),
    'longitudeMin': v => degreesMinutes(v, 'E', 'W'),
    'longitudeSec': v => degreesMinutesSeconds(v, 'E', 'W'),
//  mass and mass flow
    'kg': function(v) { return v; },
    't': Qty.swiftConverter('kg', 'tonne'),
    'lb': Qty.swiftConverter('kg', 'lb'),
    'kg/s': function(v) { return v; },
    'kg/h': Qty.swiftConverter('kg/s', 'kg/h'),
    'lb/h': Qty.swiftConverter('kg/s', 'lb/h'),
//  area
    'm2': function(v) { return v; },
    'ft2': Qty.swiftConverter('m^2', 'ft^2'),
//  power of an alternating current
    'VA': function(v) { return v; },
    'kVA': function(v) { return v/1000; },
    'VAR': function(v) { return v; },
    'kVAR': function(v) { return v/1000; },
//  force and torque
    'N': function(v) { return v; },
    'kN': function(v) { return v/1000; },
    'lbf': Qty.swiftConverter('N', 'lbf'),
    'Nm': function(v) { return v; },
    'lbf.ft': Qty.swiftConverter('N*m', 'lbf*ft'),
//  acceleration
    'm/s2': function(v) { return v; },
    'gravity': Qty.swiftConverter('m/s^2', 'gee'),
    'rad/s2': function(v) { return v; },
    'deg/s2': Qty.swiftConverter('rad/s^2', 'deg/s^2'),
//  others
    'Pa/s': function(v) { return v; },
    'hPa/h': function(v) { return v*36; },
    'T': function(v) { return v; },
    'uT': function(v) { return v*1000000; },
    'Lux': function(v) { return v; },
    'Pa.s': function(v) { return v; },
    'cP': Qty.swiftConverter('Pa*s', 'cP'),
  }

  /**
   * Converts any number to the specified unit. The function does not validate if
   * source and destination units are compatible, ie. kph to degrees will be converted
   * but will return meaningless results.
   *
   * If the unit is not know, or or the value is null, Null will be returned.
   *
   * @param {string} unit The conversion type unit
   * @param {number} value The source value
   * @return {*}  {number | null} The result of the conversion
   * @memberof UnitsService
   */
  public convertToUnit(unit: string, value: number): number | null {
    if (!(unit in this.unitConversionFunctions)) { return null; }
    if (value === null) { return null; }
    const num: number = +value; // sometime we get strings here. Weird! Lazy patch.
    return this.unitConversionFunctions[unit](num);
  }

  /**
   * Converts a number from one display unit to another of the same quantity.
   *
   * @param from The unit of the number.
   * @param to The unit to give it in.
   * @param value The number.
   * @returns The number in the new unit; null when one of the units is not known or writes a text.
   * @example units.convertBetween('knots', 'kph', 20) // 37.04
   */
  public convertBetween(from: string, to: string, value: number): number | null {
    // Every unit is a factor and an offset from the Signal K one: two points give the way back.
    const [zero, one]: unknown[] = [this.convertToUnit(from, 0), this.convertToUnit(from, 1)];
    if (typeof zero !== 'number' || typeof one !== 'number') return null;
    const converted: unknown = this.convertToUnit(to, (value - zero) / (one - zero));
    return typeof converted === 'number' ? converted : null;
  }

  /**
   * Returns the list KIP configured preferred unit conversion settings.
   * as configured by user in KIP's Units configuration.
   *
   * Ex: If a Signal K path's meta Units is set to 'm/s', KIP can automatically
   * convert to a given unit, says 'knots'. Received Signal K data is always
   * in SI units.
   *
   * @return {*}  {IUnitDefaults}
   * @memberof UnitsService
   */
  public getDefaults(): IUnitDefaults {
    return this._defaultUnits();
  }

  /** All the units of KIP, by kind of data. */
  public getConversions(): readonly IUnitGroup[] {
    return UNIT_GROUPS;
  }

  /**
   * Short symbol to display next to a value converted to the given measure, e.g. 'knots' -> 'kn',
   * 'celsius' -> '°C'.
   *
   * @param measure KIP unit measure key (a widget path's `convertUnitTo`)
   * @return the symbol, or '' for no unit
   */
  public getSymbol(measure: string | null | undefined): string {
    return unitOf(measure)?.symbol ?? measure?.trim() ?? '';
  }

  /**
   * The units that a path can be shown in, from the unit that Signal K gives it. A group converts from one unit only
   * (`IUnitGroup.signalK`): a value in another one, even one that KIP can write, is shown as it comes, never converted twice.
   *
   * Signal K sends the coordinates in degrees and every other angle in radians: degrees are never converted.
   *
   * @param path The Signal K path of the value.
   * @param asNumber Without the units that write a text (a position, a duration), for what draws the value.
   * @returns Its units. All of them when Signal K gives no unit: the user may know better.
   * @example units.getConversionsForPath('self.navigation.speedOverGround').base // 'knots'
   */
  public getConversionsForPath(path: string, asNumber = false): IConversionPathList {
    const all = this.conversionsOf(path);
    if (!asNumber) return all;
    const conversions = all.conversions
      .map(group => ({ ...group, units: group.units.filter(({ measure }) => typeof this.convertToUnit(measure, 0) === 'number') }))
      .filter(({ units }) => units.length);
    const isNumber = conversions.some(({ units }) => units.some(({ measure }) => measure === all.base));
    return { ...all, conversions, base: isNumber ? all.base : conversions[0].units[0].measure };
  }

  private conversionsOf(path: string): IConversionPathList {
    const unit = this.data.getPathUnitType(path);
    const coordinate = coordinateOf(path);
    if (coordinate && (!unit || unit === 'deg')) {
      return { base: `${coordinate}Min`, conversions: only('Position', ({ measure }) => measure === 'pdeg' || measure.startsWith(coordinate)) };
    }
    if (unit === 'deg') return { base: 'pdeg', conversions: only('Position', ({ measure }) => measure === 'pdeg') };
    if (unit === '%') return { base: 'percentraw', conversions: only('Ratio', ({ measure }) => measure === 'percentraw') };
    if (!unit) return { base: 'unitless', conversions: UNIT_GROUPS, noUnit: true };

    const group = UNIT_GROUPS.find(({ signalK }) => signalK === unit);
    if (!group) return { base: 'unitless', conversions: asReceived(unit) };
    const preferred = this._defaultUnits()[group.group];
    return { base: group.units.some(({ measure }) => measure === preferred) ? preferred : group.units[0].measure, conversions: [group] };
  }
}

/** Some of the units of a group. */
function only(name: string, isKept: (unit: IUnit) => boolean): IUnitGroup[] {
  return UNIT_GROUPS.filter(({ group }) => group === name).map(group => ({ ...group, units: group.units.filter(isKept) }));
}

/** No conversion, for a value in a unit that KIP does not convert from. */
function asReceived(unit: string): IUnitGroup[] {
  return only('Unitless', () => true).map(group => ({
    ...group, units: group.units.map(none => ({ ...none, description: `As Signal K sends it, in ${unit}` }))
  }));
}

/** A latitude or longitude as `45° 30.50' N`. */
function degreesMinutes(value: number, positive: string, negative: string): string {
  const degrees = Math.abs(value);
  const minutes = (degrees % 1) * 60;
  return `${Math.trunc(degrees)}° ${minutes.toFixed(2).padStart(5, '0')}' ${value < 0 ? negative : positive}`;
}

/** A latitude or longitude as `45° 30' 30.00" N`. */
function degreesMinutesSeconds(value: number, positive: string, negative: string): string {
  const degrees = Math.abs(value);
  const minutes = (degrees % 1) * 60;
  const seconds = (minutes % 1) * 60;
  return `${Math.trunc(degrees)}° ${Math.trunc(minutes)}' ${seconds.toFixed(2).padStart(5, '0')}" ${value < 0 ? negative : positive}`;
}
