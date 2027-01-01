/** A unit that KIP can show a value in. */
export interface IUnit {
  /** Its key: what the configurations hold. It never changes. */
  measure: string;
  /** Its short name, as sailors call it: `Knots`, `kph`. */
  name: string;
  /** What follows a value; empty for none. */
  symbol: string;
  /** What it means, when its name and its symbol do not say it. */
  description?: string;
}

/** What a kind of data is called. */
export interface IDataKind {
  name: string;
  /** Units that people know it by. */
  examples: string;
}

/** The units of one kind of data. */
export interface IUnitGroup {
  /** Its key: what the default units of the user are saved by. It never changes. */
  group: string;
  /** The unit of Signal K that they are converted from, the only one; null for a value that is not converted. */
  signalK: string | null;
  kind: IDataKind;
  units: readonly IUnit[];
}

/** The units of KIP. Each measure has its conversion in `UnitsService`. */
export const UNIT_GROUPS: readonly IUnitGroup[] = [
  {
    group: 'Unitless', signalK: null, kind: { name: 'No unit', examples: 'Signal K gives none' }, units: [
      { measure: 'unitless', name: 'No unit', symbol: '', description: 'The value as Signal K sends it' }
    ]
  },
  {
    group: 'Speed', signalK: 'm/s', kind: { name: 'Speed', examples: 'Knots, kph, mph, m/s' }, units: [
      { measure: 'knots', name: 'Knots', symbol: 'kn', description: 'Nautical miles per hour' },
      { measure: 'kph', name: 'kph', symbol: 'kph', description: 'Kilometers per hour' },
      { measure: 'mph', name: 'mph', symbol: 'mph', description: 'Miles per hour' },
      { measure: 'm/s', name: 'm/s', symbol: 'm/s', description: 'Meters per second' }
    ]
  },
  {
    group: 'Flow', signalK: 'm3/s', kind: { name: 'Flow', examples: 'L/h, gal/h' }, units: [
      { measure: 'm3/s', name: 'm³/s', symbol: 'm³/s', description: 'Cubic meters per second' },
      { measure: 'l/min', name: 'L/min', symbol: 'L/min', description: 'Liters per minute' },
      { measure: 'l/h', name: 'L/h', symbol: 'L/h', description: 'Liters per hour' },
      { measure: 'g/min', name: 'gal/min', symbol: 'gal/min', description: 'US gallons per minute' },
      { measure: 'g/h', name: 'gal/h', symbol: 'gal/h', description: 'US gallons per hour' }
    ]
  },
  {
    group: 'Fuel Distance', signalK: 'm/m3', kind: { name: 'Fuel economy', examples: 'nm/L, km/L, mpg' }, units: [
      { measure: 'm/m3', name: 'm/m³', symbol: 'm/m³', description: 'Meters per cubic meter' },
      { measure: 'nm/l', name: 'nm/L', symbol: 'nm/L', description: 'Nautical miles per liter' },
      { measure: 'nm/g', name: 'nm/gal', symbol: 'nm/gal', description: 'Nautical miles per US gallon' },
      { measure: 'km/l', name: 'km/L', symbol: 'km/L', description: 'Kilometers per liter' },
      { measure: 'mpg', name: 'mpg', symbol: 'mpg', description: 'Miles per US gallon' }
    ]
  },
  {
    group: 'Energy Distance', signalK: 'm/J', kind: { name: 'Energy economy', examples: 'nm/kWh, km/kWh' }, units: [
      { measure: 'm/J', name: 'm/J', symbol: 'm/J', description: 'Meters per joule' },
      { measure: 'nm/J', name: 'nm/J', symbol: 'nm/J', description: 'Nautical miles per joule' },
      { measure: 'km/J', name: 'km/J', symbol: 'km/J', description: 'Kilometers per joule' },
      { measure: 'nm/kWh', name: 'nm/kWh', symbol: 'nm/kWh', description: 'Nautical miles per kilowatt-hour' },
      { measure: 'km/kWh', name: 'km/kWh', symbol: 'km/kWh', description: 'Kilometers per kilowatt-hour' }
    ]
  },
  {
    group: 'Temperature', signalK: 'K', kind: { name: 'Temperature', examples: 'Celsius, Fahrenheit' }, units: [
      { measure: 'K', name: 'Kelvin', symbol: 'K' },
      { measure: 'celsius', name: 'Celsius', symbol: '°C' },
      { measure: 'fahrenheit', name: 'Fahrenheit', symbol: '°F' }
    ]
  },
  {
    group: 'Length', signalK: 'm', kind: { name: 'Distance', examples: 'Meters, feet, nautical miles' }, units: [
      { measure: 'm', name: 'Meters', symbol: 'm' },
      { measure: 'mm', name: 'Millimeters', symbol: 'mm' },
      { measure: 'fathom', name: 'Fathoms', symbol: 'fm', description: '6 feet' },
      { measure: 'nm', name: 'Nautical miles', symbol: 'nm' },
      { measure: 'km', name: 'Kilometers', symbol: 'km' },
      { measure: 'mi', name: 'Miles', symbol: 'mi' },
      { measure: 'feet', name: 'Feet', symbol: 'ft' },
      { measure: 'inch', name: 'Inches', symbol: 'in' }
    ]
  },
  {
    group: 'Volume', signalK: 'm3', kind: { name: 'Volume', examples: 'Liters, gallons' }, units: [
      { measure: 'liter', name: 'Liters', symbol: 'L' },
      { measure: 'm3', name: 'Cubic meters', symbol: 'm³' },
      { measure: 'gallon', name: 'US gallons', symbol: 'gal' }
    ]
  },
  {
    group: 'Current', signalK: 'A', kind: { name: 'Current', examples: 'Amps' }, units: [
      { measure: 'A', name: 'Amps', symbol: 'A' },
      { measure: 'mA', name: 'Milliamps', symbol: 'mA' }
    ]
  },
  {
    group: 'Potential', signalK: 'V', kind: { name: 'Voltage', examples: 'Volts' }, units: [
      { measure: 'V', name: 'Volts', symbol: 'V' },
      { measure: 'mV', name: 'Millivolts', symbol: 'mV' }
    ]
  },
  {
    group: 'Charge', signalK: 'C', kind: { name: 'Charge', examples: 'Amp-hours' }, units: [
      { measure: 'C', name: 'Coulombs', symbol: 'C' },
      { measure: 'Ah', name: 'Amp-hours', symbol: 'Ah' }
    ]
  },
  {
    group: 'Power', signalK: 'W', kind: { name: 'Power', examples: 'Watts' }, units: [
      { measure: 'W', name: 'Watts', symbol: 'W' },
      { measure: 'mW', name: 'Milliwatts', symbol: 'mW' }
    ]
  },
  {
    group: 'Energy', signalK: 'J', kind: { name: 'Energy', examples: 'Kilowatt-hours, joules' }, units: [
      { measure: 'J', name: 'Joules', symbol: 'J' },
      { measure: 'kWh', name: 'Kilowatt-hours', symbol: 'kWh' }
    ]
  },
  {
    group: 'Resistance', signalK: 'ohm', kind: { name: 'Resistance', examples: 'Ohms' }, units: [
      { measure: 'ohm', name: 'Ohms', symbol: 'Ω' },
      { measure: 'kiloohm', name: 'Kilohms', symbol: 'kΩ' }
    ]
  },
  {
    group: 'Pressure', signalK: 'Pa', kind: { name: 'Pressure', examples: 'hPa, mbar, bar, psi' }, units: [
      { measure: 'Pa', name: 'Pa', symbol: 'Pa', description: 'Pascals' },
      { measure: 'kPa', name: 'kPa', symbol: 'kPa', description: 'Kilopascals' },
      { measure: 'hPa', name: 'hPa', symbol: 'hPa', description: 'Hectopascals, same as millibars' },
      { measure: 'mbar', name: 'mbar', symbol: 'mbar', description: 'Millibars, same as hectopascals' },
      { measure: 'bar', name: 'bar', symbol: 'bar', description: 'Bars' },
      { measure: 'psi', name: 'psi', symbol: 'psi', description: 'Pounds per square inch' },
      { measure: 'mmHg', name: 'mmHg', symbol: 'mmHg', description: 'Millimeters of mercury' },
      { measure: 'inHg', name: 'inHg', symbol: 'inHg', description: 'Inches of mercury' }
    ]
  },
  {
    group: 'Density', signalK: 'kg/m3', kind: { name: 'Density', examples: 'kg/m³' }, units: [
      { measure: 'kg/m3', name: 'kg/m³', symbol: 'kg/m³', description: 'Kilograms per cubic meter' }
    ]
  },
  {
    group: 'Time', signalK: 's', kind: { name: 'Time', examples: 'Seconds, minutes, hours' }, units: [
      { measure: 's', name: 'Seconds', symbol: 's' },
      { measure: 'Minutes', name: 'Minutes', symbol: 'min' },
      { measure: 'Hours', name: 'Hours', symbol: 'h' },
      { measure: 'Days', name: 'Days', symbol: 'd' },
      { measure: 'D HH:MM:SS', name: 'Days and time', symbol: '', description: 'Such as 2d 4:30:00' }
    ]
  },
  {
    group: 'Angular Velocity', signalK: 'rad/s', kind: { name: 'Rotation', examples: 'deg/s, deg/min' }, units: [
      { measure: 'rad/s', name: 'rad/s', symbol: 'rad/s', description: 'Radians per second' },
      { measure: 'deg/s', name: 'deg/s', symbol: 'deg/s', description: 'Degrees per second' },
      { measure: 'deg/min', name: 'deg/min', symbol: 'deg/min', description: 'Degrees per minute' }
    ]
  },
  {
    group: 'Angle', signalK: 'rad', kind: { name: 'Angle', examples: 'Degrees, radians' }, units: [
      { measure: 'rad', name: 'Radians', symbol: 'rad' },
      { measure: 'deg', name: 'Degrees', symbol: '°' },
      { measure: 'grad', name: 'Gradians', symbol: 'grad', description: '400 in a circle' }
    ]
  },
  {
    group: 'Frequency', signalK: 'Hz', kind: { name: 'Frequency', examples: 'rpm, Hz' }, units: [
      { measure: 'rpm', name: 'rpm', symbol: 'rpm', description: 'Revolutions per minute' },
      { measure: 'Hz', name: 'Hz', symbol: 'Hz', description: 'Hertz' },
      { measure: 'KHz', name: 'kHz', symbol: 'kHz', description: 'Kilohertz' },
      { measure: 'MHz', name: 'MHz', symbol: 'MHz', description: 'Megahertz' },
      { measure: 'GHz', name: 'GHz', symbol: 'GHz', description: 'Gigahertz' }
    ]
  },
  {
    group: 'Ratio', signalK: 'ratio', kind: { name: 'Ratio', examples: 'Percent' }, units: [
      { measure: 'percent', name: 'Percent', symbol: '%', description: 'From a ratio: 0.5 shows 50' },
      { measure: 'percentraw', name: 'Percent, as received', symbol: '%', description: 'For a value already in percent: 50 shows 50' },
      { measure: 'ratio', name: 'Ratio', symbol: '', description: 'From 0 to 1' }
    ]
  },
  {
    group: 'Position', signalK: 'deg', kind: { name: 'Position', examples: 'Latitude, longitude' }, units: [
      { measure: 'pdeg', name: 'Decimal degrees', symbol: '°' },
      { measure: 'latitudeMin', name: 'Latitude, minutes', symbol: '', description: 'Degrees and minutes' },
      { measure: 'latitudeSec', name: 'Latitude, seconds', symbol: '', description: 'Degrees, minutes and seconds' },
      { measure: 'longitudeMin', name: 'Longitude, minutes', symbol: '', description: 'Degrees and minutes' },
      { measure: 'longitudeSec', name: 'Longitude, seconds', symbol: '', description: 'Degrees, minutes and seconds' }
    ]
  },
  {
    group: 'Mass', signalK: 'kg', kind: { name: 'Mass', examples: 'Kilograms, pounds' }, units: [
      { measure: 'kg', name: 'Kilograms', symbol: 'kg' },
      { measure: 't', name: 'Tonnes', symbol: 't', description: '1000 kilograms' },
      { measure: 'lb', name: 'Pounds', symbol: 'lb' }
    ]
  },
  {
    group: 'Area', signalK: 'm2', kind: { name: 'Area', examples: 'Square meters, square feet' }, units: [
      { measure: 'm2', name: 'Square meters', symbol: 'm²' },
      { measure: 'ft2', name: 'Square feet', symbol: 'ft²' }
    ]
  },
  {
    group: 'Apparent Power', signalK: 'VA', kind: { name: 'Apparent power', examples: 'Volt-amperes' }, units: [
      { measure: 'VA', name: 'Volt-amperes', symbol: 'VA' },
      { measure: 'kVA', name: 'kVA', symbol: 'kVA', description: 'Kilovolt-amperes' }
    ]
  },
  {
    group: 'Reactive Power', signalK: 'VAR', kind: { name: 'Reactive power', examples: 'var' }, units: [
      { measure: 'VAR', name: 'var', symbol: 'var', description: 'Volt-amperes reactive' },
      { measure: 'kVAR', name: 'kvar', symbol: 'kvar', description: 'Kilovolt-amperes reactive' }
    ]
  },
  {
    group: 'Illuminance', signalK: 'Lux', kind: { name: 'Light', examples: 'Lux' }, units: [
      { measure: 'Lux', name: 'Lux', symbol: 'lx' }
    ]
  },
  {
    group: 'Viscosity', signalK: 'Pa.s', kind: { name: 'Viscosity', examples: 'Pa·s' }, units: [
      { measure: 'Pa.s', name: 'Pa·s', symbol: 'Pa·s', description: 'Pascal-seconds' },
      { measure: 'cP', name: 'cP', symbol: 'cP', description: 'Centipoises' }
    ]
  },
  {
    group: 'Mass Flow', signalK: 'kg/s', kind: { name: 'Mass flow', examples: 'kg/s' }, units: [
      { measure: 'kg/s', name: 'kg/s', symbol: 'kg/s', description: 'Kilograms per second' },
      { measure: 'kg/h', name: 'kg/h', symbol: 'kg/h', description: 'Kilograms per hour' },
      { measure: 'lb/h', name: 'lb/h', symbol: 'lb/h', description: 'Pounds per hour' }
    ]
  },
  {
    group: 'Force', signalK: 'N', kind: { name: 'Force', examples: 'Newtons' }, units: [
      { measure: 'N', name: 'Newtons', symbol: 'N' },
      { measure: 'kN', name: 'Kilonewtons', symbol: 'kN' },
      { measure: 'lbf', name: 'Pounds-force', symbol: 'lbf' }
    ]
  },
  {
    group: 'Torque', signalK: 'Nm', kind: { name: 'Torque', examples: 'N·m, lb·ft' }, units: [
      { measure: 'Nm', name: 'N·m', symbol: 'N·m', description: 'Newton meters' },
      { measure: 'lbf.ft', name: 'lb·ft', symbol: 'lb·ft', description: 'Pound-feet' }
    ]
  },
  {
    group: 'Pressure Rate', signalK: 'Pa/s', kind: { name: 'Pressure rate', examples: 'Pa/s' }, units: [
      { measure: 'Pa/s', name: 'Pa/s', symbol: 'Pa/s', description: 'Pascals per second' },
      { measure: 'hPa/h', name: 'hPa/h', symbol: 'hPa/h', description: 'Hectopascals per hour' }
    ]
  },
  {
    group: 'Acceleration', signalK: 'm/s2', kind: { name: 'Acceleration', examples: 'm/s²' }, units: [
      { measure: 'm/s2', name: 'm/s²', symbol: 'm/s²', description: 'Meters per second squared' },
      { measure: 'gravity', name: 'g', symbol: 'g', description: '1 is the pull of gravity' }
    ]
  },
  {
    group: 'Angular Acceleration', signalK: 'rad/s2', kind: { name: 'Angular acceleration', examples: 'rad/s²' }, units: [
      { measure: 'rad/s2', name: 'rad/s²', symbol: 'rad/s²', description: 'Radians per second squared' },
      { measure: 'deg/s2', name: 'deg/s²', symbol: 'deg/s²', description: 'Degrees per second squared' }
    ]
  },
  {
    group: 'Magnetic Field', signalK: 'T', kind: { name: 'Magnetic field', examples: 'Teslas' }, units: [
      { measure: 'T', name: 'Teslas', symbol: 'T' },
      { measure: 'uT', name: 'Microteslas', symbol: 'µT' }
    ]
  }
];

const UNITS: ReadonlyMap<string, IUnit> = new Map(UNIT_GROUPS.flatMap(({ units }) => units).map(unit => [unit.measure, unit]));

/**
 * A unit of KIP.
 *
 * @param measure Its key, as a configuration holds it.
 * @returns The unit, or undefined for one that KIP does not have.
 * @example unitOf('knots')?.name // 'Knots'
 */
export function unitOf(measure: string | null | undefined): IUnit | undefined {
  return UNITS.get(measure ?? '');
}

/**
 * What the data in a unit of Signal K is called.
 *
 * @param unit The unit that Signal K gives; null for none.
 * @returns Its kind; the unit itself for one that KIP does not know.
 * @example dataKindOf('m/s').name // 'Speed'
 */
export function dataKindOf(unit: string | null): IDataKind {
  // Not an SI unit, but one of Signal K's catalog.
  if (unit === '%') return { name: 'Percentage', examples: 'Percent' };
  return UNIT_GROUPS.find(({ signalK }) => signalK === unit)?.kind ?? { name: unit ?? '', examples: '' };
}

/** The units of an angle: converted from radians. */
const ANGLES: readonly string[] = UNIT_GROUPS.filter(({ group }) => group === 'Angle').flatMap(({ units }) => units).map(({ measure }) => measure);

/** Which coordinate a path is, if it is one: Signal K sends them in degrees. */
export function coordinateOf(path: string | null | undefined): 'latitude' | 'longitude' | undefined {
  return /\.(latitude|longitude)$/.exec(path ?? '')?.[1] as 'latitude' | 'longitude' | undefined;
}

/**
 * The unit to use for one that KIP 4 and older saved. They offered the units of an angle for a latitude or a longitude,
 * which gave a wrong number, and had a second way to have no unit.
 *
 * @param path The Signal K path.
 * @param unit The key of the unit saved.
 * @returns The key of the unit to use, the same one in any other case.
 * @example repairedUnit('self.navigation.position.latitude', 'deg') // 'pdeg'
 */
export function repairedUnit(path: string | null | undefined, unit: string): string {
  if (unit === ' ') return 'unitless';
  return coordinateOf(path) && ANGLES.includes(unit) ? 'pdeg' : unit;
}
