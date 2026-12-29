import { formatNumber } from '../text/number-format.util';

export interface IScale {
  min: number;
  max: number;
  majorTicks: number[];
  /** Minor tick values between the major ticks (none when there are no major ticks). */
  minorTicks?: number[];
  /** Major tick values that get a printed number: a readable subset, always with both ends. */
  labelTicks?: number[];
}

/** Most major ticks on the scale. */
const MAX_MAJOR_TICKS = 10;
/** Most printed numbers on the scale. */
const MAX_LABELS = 6;
/** A major tick this many steps or less from min or max is skipped (min and max are ticks). */
const MIN_END_GAP = 1 / 3;
/** A label this many label steps or less from min or max is skipped (min and max are labelled). */
const MIN_LABEL_END_GAP = 1 / 2;

/**
 * Builds a linear scale that starts and ends exactly at the user's min and max, with ticks
 * on round values in between:
 * - major ticks: min, max and every multiple of a nice step (1, 2 or 5 x 10^n) between them,
 *   sized for about MAX_MAJOR_TICKS; a multiple sitting a third of a step or less from min or max is skipped;
 * - minor ticks: one halfway inside each step, like KIP;
 * - label ticks: min, max and the multiples of a wider nice step (1, 2, 2.5, 5, 10... steps)
 *   chosen so there are at most MAX_LABELS numbers; a label half a label step or less from
 *   min or max is skipped.
 * Values are snapped to the step's decimals, so there is no floating point noise (0.30000000004).
 *
 * @param {number} minValue scale min value, kept as is
 * @param {number} maxValue scale max value, kept as is
 * @return {*}  {IScale} min, max, major, minor and labelled tick values
 */
export function adjustLinearScaleAndMajorTicks(minValue: number, maxValue: number): IScale {
  const lo = Math.min(minValue, maxValue);
  const hi = Math.max(minValue, maxValue);
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi === lo) {
    const only = Number.isFinite(lo) ? [lo] : [];
    return { min: lo, max: hi, majorTicks: only, minorTicks: [], labelTicks: only };
  }

  // KIP's nice step: round the range, then round range / (maxMajorTicks - 1).
  const step = calcNiceNumber(calcNiceNumber(hi - lo, false) / (MAX_MAJOR_TICKS - 1), true);
  const decimals = (s: number) => Math.max(0, -Math.floor(Math.log10(s) + 1e-9)) + 1;
  const multiples = (s: number, gap: number): number[] => {
    const out: number[] = [];
    const d = decimals(s);
    // Strictly more than gap away from both ends.
    const tol = s * 1e-9;
    for (let k = Math.floor((lo + gap + tol) / s) + 1; k * s < hi - gap - tol; k++) {
      out.push(Number((k * s).toFixed(d)));
    }
    return out;
  };

  const onStep = (v: number, st: number) => Math.abs(v / st - Math.round(v / st)) < 1e-6;
  const majorTicks = [lo, ...multiples(step, step * MIN_END_GAP), hi];
  const minorTicks = multiples(step / 2, 0).filter(v => !onStep(v, step));

  // Smallest label step that fits; a slightly wider one wins when it lands exactly on min and
  // max (even spacing: -50 -25 0 25 50 rather than -50 -20 0 20 50).
  let labelTicks: number[] | undefined;
  let fallback = [lo, hi];
  for (const m of [1, 2, 2.5, 5, 10, 20, 25, 50, 100]) {
    const labelStep = Number((step * m).toPrecision(12));
    // 2.5 steps only where they stay round (10 -> 25, not 1 -> 2.5).
    if (fractionDigits(labelStep) > fractionDigits(step)) continue;
    const inner = multiples(labelStep, labelStep * MIN_LABEL_END_GAP);
    if (inner.length + 2 > MAX_LABELS) continue;
    if (fallback.length === 2 && inner.length) fallback = [lo, ...inner, hi];
    if (inner.length >= 2 && onStep(lo, labelStep) && onStep(hi, labelStep)) {
      labelTicks = [lo, ...inner, hi];
      break;
    }
  }
  labelTicks ??= fallback;
  return { min: lo, max: hi, majorTicks, minorTicks, labelTicks };
}

const MAX_TICK_DECIMALS = 4;

/** Number of decimals written in a value, after trimming float noise (0.25 -> 2, 10 -> 0). */
function fractionDigits(v: number): number {
  const text = String(Number(v.toPrecision(12)));
  if (text.includes('e-')) return MAX_TICK_DECIMALS;
  return text.split('.')[1]?.length ?? 0;
}

/**
 * Tick numerals for a set of labels. Scales reaching 1000 or more use thousands ("2.5k") when
 * every label stays exact that way; otherwise each label gets the decimals it needs, four at most.
 */
export function formatTicks(values: number[]): string[] {
  const clean = values.map(v => Number(v.toPrecision(12)));
  const big = clean.some(v => Math.abs(v) >= 1000);
  if (big && clean.every(v => Number.isInteger(v / 100))) {
    return clean.map(v => v === 0 ? '0' : `${tickText(v / 1000)}k`);
  }
  return clean.map(tickText);
}

/** A number as the language of the browser writes it, with the decimals it needs. */
function tickText(v: number): string {
  const rounded = Number(v.toFixed(MAX_TICK_DECIMALS));
  return formatNumber(rounded, fractionDigits(rounded));
}

function calcNiceNumber(range: number, round: boolean): number {
  const exponent = Math.floor(Math.log10(range));   // exponent of range
  const fraction = range / Math.pow(10, exponent);  // fractional part of range
  let niceFraction = 1;                  // nice, rounded fraction

  if (round) {
      if (1.5 > fraction) {
          niceFraction = 1;
      } else if (3 > fraction) {
          niceFraction = 2;
      } else if (7 > fraction) {
          niceFraction = 5;
      } else {
          niceFraction = 10;
      }
  } else {
      if (1 >= fraction) {
          niceFraction = 1;
      } else if (2 >= fraction) {
          niceFraction = 2;
      } else if (5 >= fraction) {
          niceFraction = 5;
      } else {
          niceFraction = 10;
      }
  }
  return niceFraction * Math.pow(10, exponent);
}
