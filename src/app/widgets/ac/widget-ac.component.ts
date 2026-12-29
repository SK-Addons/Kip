import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, input } from '@angular/core';
import type { ITheme } from '../../core/theme/theme.service';
import { paletteColorVar, zoneColorVar } from '../../core/theme/theme-colors.util';
import { formatNumber } from '../../core/utils/number-format.util';
import { trackedDeviceIds } from '../../core/utils/tracked-devices.util';
import { mostSevereState } from '../../core/utils/zone-state.util';
import { widgetConfig } from '../../core/widget/widget-config';
import { combine, firstLive, holdsFor, NO_READING, offZero, type Reading } from '../../core/widget/widget-reading';
import { type Device, type DeviceMetric, type DeviceMetrics, deviceReadings } from '../../widget-kit/devices/device-readings';
import { autoScale, clamp01, type ElectricalBand, ratingOf, titleCase, zoneBands } from '../../widget-kit/devices/electrical-format';
import { highestSeen } from '../../widget-kit/devices/highest-seen';
import { type WidgetDetail, WidgetDetailsComponent } from '../../widget-kit/layout/widget-details/widget-details.component';
import { WidgetLayoutComponent } from '../../widget-kit/layout/widget-layout/widget-layout.component';
import { WidgetValueComponent } from '../../widget-kit/layout/widget-value/widget-value.component';
import { StaleGroupDirective } from '../../widget-kit/stale/stale-group.directive';
import { StaleReadingDirective } from '../../widget-kit/stale/stale-reading.directive';
import { type AcLayout, DEFAULT_CONFIG, PATHS } from './widget-ac.config';

/** What the widget shows of a line, by the names Signal K and devices give it, the preferred first. */
const LINE_METRICS = {
  voltage: { names: ['lineNeutralVoltage', 'voltage'], unit: 'V' },
  current: { names: ['current'], unit: 'A' },
  frequency: { names: ['frequency'], unit: 'Hz' },
  power: { names: ['realPower', 'power'], unit: 'W' }
} as const;
type LineMetric = keyof typeof LINE_METRICS;
const LINE_METRIC_NAMES = Object.keys(LINE_METRICS) as LineMetric[];

/**
 * Where each line is under a source: `phase.<name>`, or the source itself for a single-phase one (`''`). The names
 * that are numbers are apart: they start at 0 or at 1 (see `linesOf()`).
 */
const LINE_PREFIXES = {
  l1: ['', ...phasePrefixes('A', 'L1', 'line1', 'phase1')],
  l2: phasePrefixes('B', 'L2', 'line2', 'phase2'),
  l3: phasePrefixes('C', 'L3', 'line3', 'phase3'),
  n0: ['phase.0.'],
  n1: ['phase.1.'],
  n2: ['phase.2.'],
  n3: ['phase.3.']
};
type LineKey = keyof typeof LINE_PREFIXES;

type LineMetrics = Record<`${LineKey}.${LineMetric}`, Pick<DeviceMetric, 'path'> & { unit: string }>;

/** One metric per line and thing to show: `l1.voltage`. */
const LINES = Object.fromEntries(Object.entries(LINE_PREFIXES).flatMap(([line, prefixes]) =>
  Object.entries(LINE_METRICS).map(([metric, { names, unit }]) =>
    [`${line}.${metric}`, { path: prefixes.flatMap(prefix => names.map(name => prefix + name)), unit }])
)) as Partial<LineMetrics> as LineMetrics;

/** What the widget shows of each source. */
const METRICS = {
  name: { path: 'name', type: 'text', descriptive: true },
  mode: { path: 'mode', type: 'text' },
  total: { path: 'total.realPower', unit: 'W' },
  ...LINES
} satisfies DeviceMetrics;

type Source = Device<typeof METRICS>;
type Line = Record<LineMetric, Reading<number>>;

/** Below this, a source has no supply. */
const OFF_VOLTS = 50;

/** A line, with its current as a bar. */
interface LineView extends Line {
  label: string;
  /** The end of the bar Signal K gives; null for one that follows the highest current seen. */
  limit: number | null;
  pct: number;
  color: string;
  bands: ElectricalBand[];
}

/** A source as the rows, cards and strip show it. */
interface SourceView {
  id: string;
  name: string;
  /** None of its lines has a supply. */
  off: boolean;
  /** In the most severe zone of the source. */
  power: Reading<number>;
  frequency: Reading<number>;
  /** The line with the highest load. With one line stale, nothing says it still is: it is stale too. */
  busiest: LineView;
  /** The current of the busiest line, without its unit when a limit follows. */
  amps: Reading<number>;
  /** `16 A`; empty without a limit. */
  limitText: string;
  /** Every line of a source that has several; empty for one line. */
  lines: LineView[];
  details: WidgetDetail[];
  cardDetails: WidgetDetail[];
  stateText: string;
  /** What the state comes from, for the stale mask. */
  state: Reading<unknown>;
}

/**
 * AC sources (shore power, generator, inverter output) as rows, cards or a strip. A current fills a bar against the
 * range Signal K gives it (a 16 A pedestal), with its zones as bands.
 */
@Component({
  selector: 'widget-ac',
  templateUrl: './widget-ac.component.html',
  styleUrl: './widget-ac.component.scss',
  imports: [NgTemplateOutlet, StaleGroupDirective, StaleReadingDirective, WidgetDetailsComponent, WidgetLayoutComponent, WidgetValueComponent]
})
export class WidgetAcComponent {
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  /** The cards' 270° arc (open at the bottom), measured as 100 so dash lengths are percentages. */
  protected readonly arcPath = 'M 21.7 78.3 A 40 40 0 1 1 78.3 78.3';

  private readonly config = widgetConfig(DEFAULT_CONFIG);
  private readonly sources = deviceReadings(PATHS, METRICS, () => trackedDeviceIds(this.config().ac?.trackedDevices));
  private readonly highestCurrent = highestSeen(() =>
    this.sources().flatMap(source => linesOf(source).map(({ label, line }) => [`${source.id}.${label}`, line.current] as const)));

  protected readonly layout = computed<AcLayout>(() => {
    const layout = this.config().acLayout;
    return layout === 'cards' || layout === 'compact' ? layout : 'rows';
  });
  protected readonly colorRole = computed(() => this.config().color ?? 'blue');
  /** Colour of the power and bars. */
  protected readonly color = computed(() => paletteColorVar(this.colorRole()));
  protected readonly views = computed(() => this.sources().flatMap(source => {
    const lines = linesOf(source);
    if (!lines.length && !source.total.received) return [];
    // A source that only sends its total shows as one line without readings.
    const shown = lines.length ? lines : [{ label: 'L1', line: lineOf(source, 'l1') }];
    return [sourceView(source, shown.map(({ label, line }) => this.lineView(`${source.id}.${label}`, label, line)))];
  }));

  /**
   * Rows layout: the height of each row in ems (a source of three lines has them in place of one bar and a line of
   * details). The rows share the height in proportion, and the type scales so that all of them fit.
   */
  protected readonly rowEms = computed(() => this.views().map(({ lines }) => (lines.length ? 5.0 + 1.32 * lines.length : 7.1)));
  protected readonly rowsTemplate = computed(() => this.rowEms().map(em => `minmax(0, ${em}fr)`).join(' '));
  protected readonly emTotal = computed(() => this.rowEms().reduce((a, b) => a + b, 0));

  private lineView(name: string, label: string, line: Line): LineView {
    const { current } = line;
    const limit = ratingOf(current);
    const max = limit ?? autoScale(this.highestCurrent(name), 5);
    return {
      ...line, label, limit,
      pct: clamp01((current.value ?? 0) / max) * 100,
      color: zoneColorVar(current.state) ?? 'var(--value-color)',
      bands: zoneBands(current, max)
    };
  }
}

/** The paths of a phase under its names, whatever their capitals. */
function phasePrefixes(...names: string[]): string[] {
  const spellings = names.flatMap(name => [name, name.toLowerCase(), name.toUpperCase(), titleCase(name)]);
  return [...new Set(spellings)].map(name => `phase.${name}.`);
}

function lineOf(source: Source, key: LineKey): Line {
  return Object.fromEntries(LINE_METRIC_NAMES.map(metric => [metric, source[`${key}.${metric}`]])) as Line;
}

/** Whether a line has sent something, even with no value now. */
const hasSentLine = (line: Line): boolean => LINE_METRIC_NAMES.some(metric => line[metric].received);

/** The lines a source sends, as L1 to L3. Numbered phases start at 0 when there is a phase 0, else at 1. */
function linesOf(source: Source): { label: string; line: Line }[] {
  const numbered = hasSentLine(lineOf(source, 'n0')) ? ['n0', 'n1', 'n2'] as const : ['n1', 'n2', 'n3'] as const;
  return (['l1', 'l2', 'l3'] as const).flatMap((key, index) => {
    const line = [lineOf(source, key), lineOf(source, numbered[index])].find(hasSentLine);
    return line ? [{ label: `L${index + 1}`, line }] : [];
  });
}

const sum = (...values: number[]): number => values.reduce((total, value) => total + value, 0);
const average = (...values: number[]): number => sum(...values) / values.length;

function sourceView(source: Source, lines: LineView[]): SourceView {
  const { mode, total } = source;
  const volts = lines.map(line => line.voltage).filter(({ value }) => value !== null);
  const voltage = volts.length ? combine<number[], number>(volts, average, 'V') : lines[0].voltage;
  const frequency = firstLive(lines[0].frequency, ...lines.slice(1).map(line => line.frequency));

  // A line that never sends its power is left out of the sum; one that has none now leaves no total.
  const powers = lines.map(line => line.power).filter(({ received }) => received);
  const sentOrSum = firstLive(total, powers.length ? combine<number[], number>(powers, sum, 'W') : NO_READING);
  const off = volts.length > 0 && volts.every(({ value }) => (value ?? 0) < OFF_VOLTS)
    && holdsFor(voltage, [sentOrSum, ...lines.map(line => line.current)]);
  const power = off ? offZero(sentOrSum, voltage) : sentOrSum;
  const state = mostSevereState([mode, total, ...lines.flatMap(line => LINE_METRIC_NAMES.map(metric => line[metric]))].map(reading => reading.state));

  const top = lines.reduce((best, line) => (line.pct > best.pct ? line : best));
  const stale = lines.find(line => line.current.staleness.stale)?.current.staleness;
  const busiest = { ...top, pct: off ? 0 : top.pct, current: { ...top.current, staleness: stale ?? top.current.staleness } };
  const { limit } = busiest;
  const details = [{ reading: voltage, decimals: 0 }, { reading: frequency, decimals: 1 }];
  const several = lines.length > 1;
  return {
    id: source.id,
    // From the first line that has one, not the busiest: it does not follow the load.
    name: lines.map(line => line.current.displayName).find(Boolean) || source.name.value || titleCase(source.id),
    off,
    power: off ? power : { ...power, state },
    frequency,
    busiest,
    amps: limit === null ? busiest.current : { ...busiest.current, unit: '' },
    limitText: limit === null ? '' : `${formatNumber(limit, limit < 10 ? 1 : 0)} A`,
    lines: several ? lines : [],
    details,
    cardDetails: several ? details : [{ reading: power, decimals: 0 }, ...details],
    stateText: off ? 'Off' : titleCase(mode.value ?? ''),
    state: off ? voltage : mode
  };
}
