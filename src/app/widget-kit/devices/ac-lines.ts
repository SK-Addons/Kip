import { combine, firstLive, NO_READING, type Reading } from '../../core/widget/widget-reading';
import { powerFrom } from './device-readings';
import { sum } from './electrical-format';

/** Below this, in volts, a line has no AC. */
const OFF_VOLTS = 50;

/** What a device sends of one of its AC lines. */
export interface AcLine {
  readonly voltage: Reading<number>;
  readonly current: Reading<number>;
  readonly power: Reading<number>;
}

/** Whether a voltage says that there is no AC; not without a value. */
const isLowVoltage = ({ value }: Reading<number>): boolean => value !== null && value < OFF_VOLTS;

/** Whether the lines that have a voltage are all without AC. */
export function areLinesOff(lines: readonly Pick<AcLine, 'voltage'>[]): boolean {
  const volts = withValue(lines.map(line => line.voltage));
  return volts.length > 0 && volts.every(isLowVoltage);
}

/**
 * The sum of a reading of each line, a power or a current. A line that never sends it is left out; one that has no
 * value now leaves no total, and a stale one makes the total stale.
 *
 * @param readings One per line.
 * @param unit The symbol of their unit.
 * @returns The total, without a value when no line sends it.
 * @example firstLive(source.total, totalOf(lines.map(line => line.power), 'W')) // the total sent, else the sum
 */
export function totalOf(readings: readonly Reading<number>[], unit: string): Reading<number> {
  const sent = readings.filter(({ received }) => received);
  return sent.length ? combine<number[], number>(sent, (...values) => sum(values), unit) : { ...NO_READING, unit };
}

/**
 * The voltage of a device: the average of its lines that have one.
 *
 * @param lines The lines, at least one.
 * @returns A new reading; the one of the first line when none has a value.
 */
export function averageVoltage(lines: readonly Pick<AcLine, 'voltage'>[]): Reading<number> {
  const volts = withValue(lines.map(line => line.voltage));
  return volts.length ? combine<number[], number>(volts, (...values) => sum(values) / values.length, 'V') : lines[0].voltage;
}

/**
 * The power of a line: the one it sends, else the one its voltage and current give.
 *
 * @param line The line.
 * @returns A reading in watts, received once the line sends what gives its power.
 */
export function linePower({ voltage, current, power }: AcLine): Reading<number> {
  return { ...firstLive(power, powerFrom(voltage, current)), received: power.received || (voltage.received && current.received) };
}

/**
 * The line with the highest load. With the current of one line stale, nothing says it still is: its current is stale too.
 *
 * @param lines The lines, at least one, each with how full its bar is, on scales that compare.
 * @returns A copy of the line.
 */
export function busiestLine<L extends { pct: number; current: Reading<number> }>(lines: readonly L[]): L {
  const top = lines.reduce((best, line) => (line.pct > best.pct ? line : best));
  const stale = lines.find(line => line.current.staleness.stale)?.current.staleness;
  return { ...top, current: { ...top.current, staleness: stale ?? top.current.staleness } };
}

const withValue = (readings: readonly Reading<number>[]): Reading<number>[] => readings.filter(({ value }) => value !== null);
