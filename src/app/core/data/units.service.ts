import { DataService } from './data.service';
import { inject, Service } from '@angular/core';
import Qty from 'js-quantities';

import { ConfigService } from '../config/config.service';
import { betweenInverseUnits, INVERSE_CONVERTERS, isInverseUnit, turnOver } from './inverse-units';

/**
 * All valid Signal K numeric units supported by KIP.
 *
 * Allowed values:
 * - 's'        (seconds)
 * - 'Hz'       (hertz)
 * - 'm3'       (cubic meters)
 * - 'm3/s'     (cubic meters per second)
 * - 'kg/s'     (kilograms per second)
 * - 'kg/m3'    (kilograms per cubic meter)
 * - 'deg'      (degrees)
 * - 'rad'      (radians)
 * - 'rad/s'    (radians per second)
 * - 'A'        (amperes)
 * - 'C'        (coulombs)
 * - 'V'        (volts)
 * - 'W'        (watts)
 * - 'Nm'       (newton meters)
 * - 'J'        (joules)
 * - 'ohm'      (ohms)
 * - 'm'        (meters)
 * - 'm/s'      (meters per second)
 * - 'm2'       (square meters)
 * - 'K'        (kelvin)
 * - 'Pa'       (pascals)
 * - 'kg'       (kilograms)
 * - 'ratio'    (ratio, 0-1)
 * - 'm/s2'     (meters per second squared)
 * - 'rad/s2'   (radians per second squared)
 * - 'N'        (newtons)
 * - 'T'        (tesla)
 * - 'Lux'      (lux)
 * - 'Pa/s'     (pascals per second)
 * - 'Pa.s'     (pascal seconds)
 * - 'unitless' (no unit)
 * - null       (no filter)
 */
export type TValidSkUnits = 's' | 'Hz' | 'm3' | 'm3/s' | 'kg/s' | 'kg/m3' | 'deg' | 'rad' | 'rad/s' | 'A' | 'C' | 'V' | 'W' | 'Nm' | 'J' | 'ohm' | 'm' | 'm/s' | 'm2' | 'K' | 'Pa' | 'kg' | 'ratio' | 'm/s2' | 'rad/s2' | 'N' | 'T' | 'Lux' | 'Pa/s' | 'Pa.s' | 'unitless' | null;

/**
 * Interface for a list of possible Kip value type conversions for a given path.
 *
 * @export
 * @interface IConversionPathList
 */
export interface IConversionPathList {
  base: string;
  conversions: IUnitGroup[];
}
/**
 *  Group of Kip units array
 */
export interface IUnitGroup {
  group: string;
  units: IUnit[];
}

/**
 * Individual Kip units system measures definition
 */
export interface IUnit {
  measure: string;
  description: string;
  /** Short display symbol when the measure key isn't one already, e.g. 'knots' -> 'kn'. Empty: no unit shown. */
  symbol?: string;
}

/**
 * Interface for defaults Units per unit Groups to be applied
 */
export type IUnitDefaults = Record<string, string>;

/**
 * Interface for supported path value units provided by Signal K (schema v 1.7)
 * See: https://github.com/SignalK/specification/blob/master/schemas/definitions.json
 */
export interface ISkBaseUnit {
  unit: TValidSkUnits;
  properties: ISkUnitProperties;
}

/**
 * Interface describing units properties
 */
export interface ISkUnitProperties {
  display: string,
  quantity: string,
  quantityDisplay: string,
  description: string
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type UnitConverter = (v: any) => any;

@Service({ autoProvided: false })
export class UnitsService {
  private data = inject(DataService);


  /**
   * Definition of available Kip units to be used for conversion.
   * Measure property has to match one Unit Conversion Function for proper operation.
   * Description is human readable property.
   */
  private readonly _conversionList: IUnitGroup[] = [
    { group: 'Unitless', units: [
      { measure: 'unitless', description: "As-Is numeric value", symbol: '' },
      { measure: ' ', description: "No unit label - As-Is numeric value", symbol: '' }
    ] },
    { group: 'Speed', units: [
      { measure: 'knots', description: "Knots - Nautical miles per hour", symbol: 'kn'},
      { measure: 'kph', description: "kph - Kilometers per hour"},
      { measure: 'mph', description: "mph - Miles per hour"},
      { measure: 'm/s', description: "m/s - Meters per second (base)"}
    ] },
    { group: 'Flow', units: [
      { measure: 'm3/s', description: "Cubic meters per second (base)"},
      { measure: 'l/min', description: "Liters per minute", symbol: 'L/min'},
      { measure: 'l/h', description: "Liters per hour", symbol: 'L/h'},
      { measure: 'g/min', description: "Gallons per minute", symbol: 'gal/min'},
      { measure: 'g/h', description: "Gallons per hour", symbol: 'gal/h'}
    ] },
    { group: 'Fuel Distance', units: [
      { measure: 'm/m3', description: "Meters per cubic meter (base)"},
      { measure: 'nm/l', description: "Nautical Miles per liter"},
      { measure: 'nm/g', description: "Nautical Miles per gallon"},
      { measure: 'km/l', description: "Kilometers per liter"},
      { measure: 'mpg', description: "Miles per Gallon"},
      { measure: 'l/nm', description: "Liters per nautical mile", symbol: 'L/nm'},
      { measure: 'g/nm', description: "Gallons per nautical mile", symbol: 'gal/nm'},
      { measure: 'l/100km', description: "Liters per 100 kilometers", symbol: 'L/100 km'},
    ] },
    { group: 'Energy Distance', units: [
      { measure: 'm/J', description: "Meters per Joule (base)"},
      { measure: 'nm/J', description: "Nautical Miles per Joule"},
      { measure: 'km/J', description: "Kilometers per Joule"},
      { measure: 'nm/kWh', description: "Nautical Miles per Kilowatt-hour"},
      { measure: 'km/kWh', description: "Kilometers per Kilowatt-hour"},
      { measure: 'kWh/nm', description: "Kilowatt-hours per nautical mile"},
      { measure: 'kWh/km', description: "Kilowatt-hours per kilometer"},
    ] },
    { group: 'Temperature', units: [
      { measure: 'K', description: "Kelvin (base)"},
      { measure: 'celsius', description: "Celsius", symbol: '°C'},
      { measure: 'fahrenheit', description: "Fahrenheit", symbol: '°F'}
     ] },
    { group: 'Length', units: [
      { measure: 'm', description: "Meters (base)"},
      { measure: 'mm', description: "Millimeters"},
      { measure: 'fathom', description: "Fathoms", symbol: 'fm'},
      { measure: 'nm', description: "Nautical Miles"},
      { measure: 'km', description: "Kilometers"},
      { measure: 'mi', description: "Miles"},
      { measure: 'feet', description: "Feet", symbol: 'ft'},
      { measure: 'inch', description: "Inches", symbol: 'in'},
    ] },
    { group: 'Volume', units: [
      { measure: 'liter', description: "Liters (base)", symbol: 'L'},
      { measure: 'm3', description: "Cubic Meters", symbol: 'm³'},
      { measure: 'gallon', description: "Gallons", symbol: 'gal'},
     ] },
    { group: 'Current', units: [
      { measure: 'A', description: "Amperes (base)"},
      { measure: 'mA', description: "Milliamperes"}
    ] },
    { group: 'Potential', units: [
      { measure: 'V', description: "Volts (base)"},
      { measure: 'mV', description: "Millivolts"}
    ] },
    { group: 'Charge', units: [
      { measure: 'C', description: "Coulomb (base)"},
      { measure: 'Ah', description: "Ampere*Hours"},
    ] },
    { group: 'Power', units: [
      { measure: 'W', description: "Watts (base)"},
      { measure: 'mW', description: "Milliwatts"},
    ] },
    { group: 'Energy', units: [
      { measure: 'J', description: "Joules (base)"},
      { measure: 'kWh', description: "Kilowatt*Hours"},
    ] },
    { group: 'Resistance', units: [
      { measure: 'ohm', description: "\u2126 (base)", symbol: 'Ω'},
      { measure: 'kiloohm', description: "k\u2126", symbol: 'kΩ'},
    ] },
    { group: 'Pressure', units: [
      { measure: 'Pa', description: "Pa (base)" },
      { measure: 'kPa', description: "kPa" },
      { measure: 'hPa', description: "hPa" },
      { measure: 'mbar', description: "mbar" },
      { measure: 'bar', description: "Bars" },
      { measure: 'psi', description: "psi" },
      { measure: 'mmHg', description: "mmHg" },
      { measure: 'inHg', description: "inHg" },
    ] },
    { group: 'Density', units: [ { measure: 'kg/m3', description: "Air density - kg/cubic meter (base)"} ] },
    { group: 'Time', units: [
      { measure: 's', description: "Seconds (base)" },
      { measure: 'Minutes', description: "Minutes", symbol: 'min' },
      { measure: 'Hours', description: "Hours", symbol: 'h' },
      { measure: 'Days', description: "Days", symbol: 'd' },
      { measure: 'D HH:MM:SS', description: "Day Hour:Minute:sec", symbol: ''}
    ] },
    { group: 'Angular Velocity', units: [
      { measure: 'rad/s', description: "Radians per second (base)" },
      { measure: 'deg/s', description: "Degrees per second" },
      { measure: 'deg/min', description: "Degrees per minute" },
    ] },
    { group: 'Angle', units: [
      { measure: 'rad', description: "Radians (base)" },
      { measure: 'deg', description: "Degrees", symbol: '°' },
      { measure: 'grad', description: "Gradians" },
    ] },
    { group: 'Frequency', units: [
      { measure: 'rpm', description: "RPM - Rotations per minute" },
      { measure: 'Hz', description: "Hz - Hertz (base)" },
      { measure: 'KHz', description: "KHz - Kilohertz" },
      { measure: 'MHz', description: "MHz - Megahertz" },
      { measure: 'GHz', description: "GHz - Gigahertz" },
    ] },
    { group: 'Ratio', units: [
      { measure: 'percent', description: "As percentage value", symbol: '%' },
      { measure: 'percentraw', description: "As ratio 0-1 with % sign", symbol: '%' },
      { measure: 'ratio', description: "Ratio 0-1 (base)", symbol: '' }
    ] },
    { group: 'Position', units: [
      { measure: 'pdeg', description: "Position Degrees", symbol: '°' },
      { measure: 'latitudeMin', description: "Latitude in minutes", symbol: '' },
      { measure: 'latitudeSec', description: "Latitude in seconds", symbol: '' },
      { measure: 'longitudeMin', description: "Longitude in minutes", symbol: '' },
      { measure: 'longitudeSec', description: "Longitude in seconds", symbol: '' },
    ] },
  ];

  public readonly skBaseUnits: ISkBaseUnit[] =
    [
      { unit: "s", properties: {
          display: "s",
          quantity: "Time",
          quantityDisplay: "t",
          description: "Elapsed time (interval) in seconds"
        }
      },
      { unit: "Hz", properties: {
          display: "Hz",
          quantity: "Frequency",
          quantityDisplay: "f",
          description: "Frequency in Hertz"
        }
      },
      { unit: "m3", properties: {
          display: "m\u00b3",
          quantity: "Volume",
          quantityDisplay: "V",
          description: "Volume in cubic meters"
        }
      },
      { unit: "m3/s", properties: {
          display: "m\u00b3/s",
          quantity: "Flow",
          quantityDisplay: "Q",
          description: "Liquid or gas flow in cubic meters per second"
        }
      },
      { unit: "kg/s", properties: {
          display: "kg/s",
          quantity: "Mass flow rate",
          quantityDisplay: "\u1e41",
          description: "Liquid or gas flow in kilograms per second"
        }
      },
      { unit: "kg/m3", properties: {
          display: "kg/m\u00b3",
          quantity: "Density",
          quantityDisplay: "\u03c1",
          description: "Density in kg per cubic meter"
        }
      },
      { unit: "deg", properties: {
          display: "Position",
          quantity: "Angle",
          quantityDisplay: "\u2220",
          description: "Latitude or longitude in decimal degrees"
        }
      },
      { unit: "rad", properties: {
          display: "\u00b0",
          quantity: "Angle",
          quantityDisplay: "\u2220",
          description: "Angular arc in radians"
        }
      },
      { unit: "rad/s", properties: {
          display: "\u33ad/s",
          quantity: "Rotation",
          quantityDisplay: "\u03c9",
          description: "Angular rate in radians per second"
        }
      },
      { unit: "A", properties: {
          display: "A",
          quantity: "Current",
          quantityDisplay: "I",
          description: "Electrical current in ampere"
        }
      },
      { unit: "C", properties: {
          display: "C",
          quantity: "Charge",
          quantityDisplay: "Q",
          description: "Electrical charge in Coulomb"
        }
      },
      { unit: "V", properties: {
          display: "V",
          quantity: "Voltage",
          quantityDisplay: "V",
          description: "Electrical potential in volt"
        }
      },
      { unit: "W", properties: {
          display: "W",
          quantity: "Power",
          quantityDisplay: "P",
          description: "Power in watt"
        }
      },
      { unit: "Nm", properties: {
          display: "Nm",
          quantity: "Torque",
          quantityDisplay: "\u03c4",
          description: "Torque in Newton meter"
        }
      },
      { unit: "J", properties: {
          display: "J",
          quantity: "Energy",
          quantityDisplay: "E",
          description: "Electrical energy in joule"
        }
      },
      { unit: "ohm", properties: {
          display: "\u2126",
          quantity: "Resistance",
          quantityDisplay: "R",
          description: "Electrical resistance in ohm"
        }
      },
      { unit: "m", properties: {
          display: "m",
          quantity: "Distance",
          quantityDisplay: "d",
          description: "Distance in meters"
        }
      },
      { unit: "m/s", properties: {
          display: "m/s",
          quantity: "Speed",
          quantityDisplay: "v",
          description: "Speed in meters per second"
        }
      },
      { unit: "m2", properties: {
          display: "\u33a1",
          quantity: "Area",
          quantityDisplay: "A",
          description: "(Surface) area in square meters"
        }
      },
      { unit: "K", properties: {
          display: "K",
          quantity: "Temperature",
          quantityDisplay: "T",
          description: "Temperature in kelvin"
        }
      },
      { unit: "Pa", properties: {
          display: "Pa",
          quantity: "Pressure",
          quantityDisplay: "P",
          description: "Pressure in pascal"
        }
      },
      { unit: "kg", properties: {
          display: "kg",
          quantity: "Mass",
          quantityDisplay: "m",
          description: "Mass in kilogram"
        }
      },
      { unit: "ratio", properties: {
          display: "",
          quantity: "Ratio",
          quantityDisplay: "\u03c6",
          description: "Relative value compared to reference or normal value. 0 = 0%, 1 = 100%, 1e-3 = 1 ppt"
        }
      },
      { unit: "m/s2", properties: {
          display: "m/s\u00b2",
          quantity: "Acceleration",
          quantityDisplay: "a",
          description: "Acceleration in meters per second squared"
        }
      },
      { unit: "rad/s2", properties: {
          display: "rad/s\u00b2",
          quantity: "Angular acceleration",
          quantityDisplay: "a",
          description: "Angular acceleration in radians per second squared"
        }
      },
      { unit: "N", properties: {
          display: "N",
          quantity: "Force",
          quantityDisplay: "F",
          description: "Force in newton"
        }
      },
      { unit: "T", properties: {
          display: "T",
          quantity: "Magnetic field",
          quantityDisplay: "B",
          description: "Magnetic field strength in tesla"
        }
      },
      { unit: "Lux", properties: {
          display: "lx",
          quantity: "Light Intensity",
          quantityDisplay: "Ev",
          description: "Light Intensity in lux"
        }
      },
      { unit: "Pa/s", properties: {
          display: "Pa/s",
          quantity: "Pressure rate",
          quantityDisplay: "R",
          description: "Pressure change rate in pascal per second"
        }
      },
      { unit: "Pa.s", properties: {
          display: "Pa s",
          quantity: "Viscosity",
          quantityDisplay: "\u03bc",
          description: "Viscosity in pascal seconds"
        }
      }
    ];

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
//  consumption by distance, fuel and energy
    ...INVERSE_CONVERTERS,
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
  }

  /**
   * Converts any number to the specified unit. The function does not validate if
   * source and destination units are compatible, ie. kph to degrees will be converted
   * but will return meaningless results.
   *
   * If the unit is not know, or or the value is null, Null will be returned. So it is for 0 in an
   * inverse unit (L/nm): `convertedOr()` tells it from a unit not known.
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
   * @returns The number in the new unit; null when one of the units is not known or writes a text, and for 0 between
   * an economy and a consumption.
   * @example units.convertBetween('knots', 'kph', 20) // 37.04
   */
  public convertBetween(from: string, to: string, value: number): number | null {
    if (isInverseUnit(from)) {
      if (isInverseUnit(to)) return betweenInverseUnits(from, to, value);
      const economy = turnOver(from, value);
      const result: unknown = economy === null ? null : this.convertToUnit(to, economy);
      return typeof result === 'number' ? result : null;
    }
    // Every other unit is a factor and an offset from the Signal K one: two points give the way back.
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

  /**
   * Return the list of possible conversions matrix by unit groups. Useful
   * to present possible conversion or select a conversation units that are
   * related.
   *
   * @return {*}  {IUnitGroup[]} an array of units by groups
   * @memberof UnitsService
   */
  public getConversions(): IUnitGroup[] {
    return this._conversionList;
  }

  /**
   * Short symbol to display next to a value converted to the given measure, e.g. 'knots' -> 'kn',
   * 'celsius' -> '°C'. Measures whose key is already a symbol ('kph', 'V', 'kPa'...) are returned as is.
   *
   * @param measure KIP unit measure key (a widget path's `convertUnitTo`)
   * @return the symbol, or '' for no unit
   */
  public getSymbol(measure: string | null | undefined): string {
    if (!measure) return '';
    for (const group of this._conversionList) {
      const unit = group.units.find(u => u.measure === measure);
      if (unit) return unit.symbol ?? unit.measure;
    }
    return measure;
  }

  /**
   * Obtain a list of possible Kip value type conversions for a given path. ie,.: Speed conversion group
   * (kph, Knots, etc.). The conversion list will be trimmed to only the conversions for the group in question.
   * If a base value type (provided by server) for a path cannot be found,
   * the full list is returned and with 'unitless' as the base. Same goes if the value type exists,
   * but Kip does not handle it...yet.
   *
   * @param path The Signal K path of the value
   * @return conversions Full list array or subset of list array
   */
  public getConversionsForPath(path: string): IConversionPathList {
    const pathUnitType = this.data.getPathUnitType(path);
    const UNITLESS = 'unitless';
    let defaultUnit = "unitless";

    if (pathUnitType === null || pathUnitType === 'RFC 3339 (UTC)') {
      return { base: UNITLESS, conversions: this._conversionList };
    } else {
      const groupList = this._conversionList.filter(unitGroup => {
        if (unitGroup.group == 'Position' && (path.includes('position.latitude') || path.includes('position.longitude'))) {
          return true;
        }

        const unitExists = unitGroup.units.find(unit => unit.measure == pathUnitType);
        if (unitExists) {
          defaultUnit = this._defaultUnits()[unitGroup.group];
          return true;
        }

        return false;
      });

      if (groupList.length > 0) {
        return { base: defaultUnit, conversions: groupList };
      }

      console.log("[Units Service] Unit type: " + pathUnitType + ", found for path: " + path + "\nbut Kip does not support it.");
      return { base: UNITLESS, conversions: this._conversionList };
    }
  }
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
