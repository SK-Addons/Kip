import { linkedSignal } from '@angular/core';
import type { Reading } from '../../core/widget/widget-reading';

/** The readings to follow, each with a name of its own. */
export type NamedReadings = readonly (readonly [name: string, reading: Reading<number>])[];

/** The highest value, and the unit it is in. */
interface Peak {
  value: number;
  unit: string;
}

/**
 * Keeps the highest value of readings: the end of a scale that Signal K does not give, which grows and never
 * shrinks back. It starts again when the unit of a reading changes. To call in a field of the component.
 *
 * @param readings The readings to follow, by name; what leaves the list keeps its highest value.
 * @returns Gives the highest value of a name, as a signal does; 0 before it has one.
 *
 * @example
 * private readonly highest = highestSeen(() => this.engines().map(({ id, fuel }) => [id, fuel] as const));
 * // in a computed: autoScale(this.highest(engine.id), 5)
 */
export function highestSeen(readings: () => NamedReadings): (name: string) => number {
  const peaks = linkedSignal<NamedReadings, ReadonlyMap<string, Peak>>({
    source: readings,
    computation: (now, previous) => withPeaks(previous?.value ?? new Map(), now)
  });
  return name => peaks().get(name)?.value ?? 0;
}

/** The peaks with the values of now; the same map when none grew. */
function withPeaks(peaks: ReadonlyMap<string, Peak>, readings: NamedReadings): ReadonlyMap<string, Peak> {
  const grown = readings.flatMap(([name, { value, unit }]): [string, Peak][] => {
    const peak = peaks.get(name);
    return value !== null && (peak?.unit !== unit || value > peak.value) ? [[name, { value, unit }]] : [];
  });
  return grown.length ? new Map([...peaks, ...grown]) : peaks;
}
