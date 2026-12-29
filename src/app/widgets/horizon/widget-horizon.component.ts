import { Component, ElementRef, OnDestroy, Signal, WritableSignal, afterRenderEffect, computed, effect, inject, input, signal, untracked, viewChild, viewChildren } from '@angular/core';
import { widgetConfig } from '../../widget-kit/runtime/widget-runtime.directive';
import { WidgetDataDirective } from '../../widget-kit/runtime/widget-data.directive';
import type { Reading } from '../../widget-kit/runtime/widget-reading';
import { IPathUpdate } from '../../core/data/data.service';
import { ITheme } from '../../core/theme/theme.service';
import { formatNumber } from '../../widget-kit/text/number-format.util';
import { paletteColorVar } from '../../core/theme/theme-colors.util';
import { gaugeTweenMs, interpolateValue, stopTween, tweenTo } from '../../widget-kit/gauges/tween.util';
import { DIAL_CX, DIAL_CY, range, ringArc, rotate } from '../../widget-kit/gauges/dial-geometry';
import { ARC_SCALE, IArcScale, buildArcScale } from '../../widget-kit/gauges/arc-scale';
import { WidgetLayoutComponent } from '../../widget-kit/layout/layout.component';
import { StaleReadingDirective } from '../../widget-kit/stale/stale-reading.directive';
import { DEFAULT_CONFIG, PATHS } from './widget-horizon.config';

type Axis = 'pitch' | 'roll';

/** One arc scale of the dial, on the 300 x 300 dial canvas, and the axis it shows. */
interface IAxisScale extends IArcScale {
  axis: Axis;
  /** Roll arc only: a strip along the band's inner edge, port half and starboard half. */
  portStrip: string;
  starboardStrip: string;
}

/** Inner radius of the arc scales' bands; their outer edge is a band's thickness further. */
const R_IN = 102;
const R_OUT = R_IN + ARC_SCALE.band;
/** Port and starboard strips on the roll band's inner edge. */
const SIDE_STRIP = 3;
/** Degrees between tick marks; every second one is a major tick. */
const TICK_STEP = 5;
/** Roll can reach 40° on a sailboat; pitch rarely passes 20°. */
const ROLL_SPAN = 40;
const PITCH_SPAN = 20;
/** Readings kept for the range of motion band. */
const RANGE_WINDOW_MS = 60_000;

/**
 * Arc scale around the dial. The value maps one to one to the dial: a 10° roll turns the needle
 * 10°, like the mast of the boat drawn in the centre, so each needle points along the boat.
 * `direction` is the way the needle turns for a positive value: 1 clockwise, -1 anticlockwise.
 */
function buildScale(axis: Axis, centre: number, direction: 1 | -1, span: number, labelStep: number | null): IAxisScale {
  const labels = labelStep === null ? [] : range(-span, span + labelStep / 2, labelStep).filter(v => Math.round(v) !== 0);
  const scale = buildArcScale({
    cx: DIAL_CX, cy: DIAL_CY, radius: R_IN,
    min: -span, max: span, minAngle: centre - direction * span, maxAngle: centre + direction * span,
    minorStep: TICK_STEP, majorStep: TICK_STEP * 2, labels,
  });
  return {
    ...scale,
    axis,
    portStrip: axis === 'roll' ? ringArc(R_IN, R_IN + SIDE_STRIP, centre - span, centre, SIDE_STRIP / 2) : '',
    starboardStrip: axis === 'roll' ? ringArc(R_IN, R_IN + SIDE_STRIP, centre, centre + span, SIDE_STRIP / 2) : '',
  };
}

/**
 * Roll on the top arc (mast of the boat seen from astern, starboard to the right), pitch on the
 * right and left arcs (bow and stern of the boat seen from port, bow to the right: bow up turns it
 * anticlockwise). No bottom arc: the readings can go there. Numerals on the top and right arcs
 * only: the left one mirrors the right.
 */
const SCALES: readonly IAxisScale[] = [
  buildScale('roll', 0, 1, ROLL_SPAN, 20),
  buildScale('pitch', 90, -1, PITCH_SPAN, 10),
  buildScale('pitch', 270, -1, PITCH_SPAN, null),
];

/** The boats are drawn at this scale around the dial centre. */
const BOAT_SCALE = 0.75;
/** Bottom of the stern view's keel bulb, in boat units: its ellipse in the template (cy 46, ry 5). */
const STERN_KEEL_BOTTOM = 46 + 5;
/** Level line: across the dial, inside the bands. */
const LEVEL_HALF_WIDTH = R_IN - 6;
/**
 * Room on each side of the drawing, between its outer ink and the tile padding: as much as the
 * right arc's numerals reach past the end of the pitch ticks.
 */
const SIDE_ROOM = Math.max(...SCALES.filter(s => s.axis === 'pitch').flatMap(s => s.labels).map(l => l.x - DIAL_CX))
  + ARC_SCALE.numeralHalfWidth - (R_OUT + ARC_SCALE.majorTick);

interface IView {
  box: string;
  /** Drawing height over width. */
  ratio: number;
}

/**
 * The viewBox for the axes shown, cut to the edges of what is drawn (numerals, pitch ticks, level
 * line and boats) with the same room on both sides, whatever is shown, so the dial sits as far
 * from the edge of its zone left or right.
 */
function buildView(showPitch: boolean, showRoll: boolean): IView {
  const labels = SCALES.filter(s => (s.axis === 'pitch' ? showPitch : showRoll)).flatMap(s => s.labels);
  const ticks = showPitch ? R_OUT + ARC_SCALE.majorTick : 0;
  const reach = (side: 1 | -1) => Math.max(LEVEL_HALF_WIDTH, ticks,
    ...labels.filter(l => side * (l.x - DIAL_CX) > 0).map(l => side * (l.x - DIAL_CX) + ARC_SCALE.numeralHalfWidth));
  const left = DIAL_CX - reach(-1) - SIDE_ROOM;
  const width = reach(-1) + reach(1) + 2 * SIDE_ROOM;
  const top = Math.min(...labels.map(l => l.y)) - ARC_SCALE.numeralHalfHeight;
  const sternKeel = showRoll ? DIAL_CY + STERN_KEEL_BOTTOM * BOAT_SCALE : -Infinity;
  const bottom = Math.max(sternKeel, ...labels.map(l => l.y + ARC_SCALE.numeralHalfHeight));
  return {
    box: [left, top, width, bottom - top].map(v => v.toFixed(2)).join(' '),
    ratio: (bottom - top) / width,
  };
}

/** Bands are drawn around (0, 0); the boats too, at their scale. */
const CENTRE_TRANSFORM = `translate(${DIAL_CX} ${DIAL_CY})`;
const BOAT_TRANSFORM = `${CENTRE_TRANSFORM} scale(${BOAT_SCALE})`;
/** Path key of each axis. */
const PATH_KEYS = { pitch: 'gaugePitchPath', roll: 'gaugeRollPath' } as const;

/** One reading with the samples of the recent range of motion. */
interface ISample { time: number; value: number; }

/** One reading as shown: its label, value and side word. */
interface IReadout { axis: Axis; label: string; value: number | null; text: string; side: string; reading: Reading<number>; }

/**
 * Pitch & Heel: arc scales around a small sailboat, after the OpenBridge pitch-roll instrument.
 * The boat seen from astern leans with the roll and the one seen from the side tilts with the
 * pitch; a needle on each arc shows the reading, and a band the range of the last minute. The
 * readings are HTML, under the boat or in a column left or right of the dial.
 */
@Component({
  selector: 'widget-horizon',
  templateUrl: './widget-horizon.component.html',
  styleUrl: './widget-horizon.component.scss',
  imports: [WidgetLayoutComponent, StaleReadingDirective],
  host: {
    '[style.--pitch-roll-dim]': 'dimColor()',
    '[style.--pitch-roll-dimmer]': 'dimmerColor()',
    '[style.--pitch-roll-dial-ratio]': 'view().ratio',
  }
})
export class WidgetHorizonComponent implements OnDestroy {
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  private readonly streams = inject(WidgetDataDirective);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly config = widgetConfig(DEFAULT_CONFIG, PATHS);
  private readonly paths = computed(() => this.config().paths);

  protected readonly scales = SCALES;
  protected readonly boatTransform = BOAT_TRANSFORM;
  /** Level reference line, across the dial inside the bands. */
  protected readonly levelLine = `M${DIAL_CX - LEVEL_HALF_WIDTH} ${DIAL_CY}H${DIAL_CX + LEVEL_HALF_WIDTH}`;

  private readonly needles = viewChildren<ElementRef<SVGPathElement>>('needle');
  private readonly sideBoat = viewChild<ElementRef<SVGGElement>>('sideBoat');
  private readonly sternBoat = viewChild<ElementRef<SVGGElement>>('sternBoat');

  /** The data of each axis, in degrees: the last value while it is stale. An axis that is off does not count. */
  private readonly readings: Record<Axis, Signal<Reading<number>>> = {
    pitch: this.streams.reading<number>(PATH_KEYS.pitch, () => this.showPitch()),
    roll: this.streams.reading<number>(PATH_KEYS.roll, () => this.showRoll()),
  };
  /** Readings of the last minute, for the range of motion band. */
  private readonly samples: Record<Axis, WritableSignal<readonly ISample[]>> = { pitch: signal([]), roll: signal([]) };
  /** Angles currently drawn, for the tweens. */
  private readonly shown: Record<Axis, number | null> = { pitch: null, roll: null };

  /** Each axis shows its arcs, its boat and its reading, unless its option is off. */
  protected readonly showPitch = computed(() => this.config().gauge?.showPitch !== false);
  protected readonly showRoll = computed(() => this.config().gauge?.showRoll !== false);
  /** The drawing cut to the axes shown; with both hidden, as with roll alone. */
  protected readonly view = computed(() => buildView(this.showPitch(), this.showRoll() || !this.showPitch()));
  /** Readings under the boat (default), or both in a column left or right of the dial. */
  protected readonly readoutPosition = computed(() => {
    const position = this.config().gauge?.readoutPosition;
    return position === 'left' || position === 'right' ? position : 'bottom';
  });

  protected readonly title = computed(() => this.config().title ?? '');
  protected readonly colorRole = computed(() => this.config().color ?? 'contrast');
  protected readonly dimColor = computed(() => paletteColorVar(this.colorRole(), 'dim'));
  protected readonly dimmerColor = computed(() => paletteColorVar(this.colorRole(), 'dimmer'));

  /** Values with the reverse options applied: + is bow up for pitch, starboard down for roll. Null without one. */
  private readonly values: Record<Axis, Signal<number | null>> = {
    pitch: computed(() => signed(this.readings.pitch().value, this.config().gauge?.invertPitch)),
    roll: computed(() => signed(this.readings.roll().value, this.config().gauge?.invertRoll)),
  };

  /**
   * Readings shown, pitch then heel. Values without sign, as on the arcs: the side word after them
   * gives the direction, like the Heel gauge's (Port / Stbd / Level). Level when the shown value is zero.
   */
  protected readonly readouts = computed<IReadout[]>(() => {
    const out: IReadout[] = [];
    if (this.showPitch()) out.push(this.readout('pitch', 'Pitch', 'Up', 'Down'));
    if (this.showRoll()) out.push(this.readout('roll', 'Heel', 'Stbd', 'Port'));
    return out;
  });

  /** The drawing mixes both axes: one mask covers it as soon as one of those shown is stale. */
  protected readonly drawingStale = computed(() => this.readouts().some(r => r.reading.staleness.stale));

  /** Range of motion band of each scale, in scale order; empty while there is no range to show. */
  protected readonly rangeArcs = computed(() => SCALES.map(s => {
    const range = this.rangeOf(s.axis);
    if (!range) return '';
    const [lo, hi] = range.map(v => s.angle(v));
    return ringArc(R_IN, R_OUT, lo, hi);
  }));

  /** Scales shown, in scale order: each goes with its axis option. */
  protected readonly scaleVisible = computed(() => SCALES.map(s => (s.axis === 'pitch' ? this.showPitch() : this.showRoll())));

  /** Needles of each scale show only with a reading (inside a hidden scale, they stay hidden). */
  protected readonly needleVisible = computed(() => SCALES.map(s => this.values[s.axis]() != null));

  /** One update handler per axis, the same each time, so observing again is a no-op for the streams. */
  private readonly onUpdate: Record<Axis, (update: IPathUpdate) => false> = {
    pitch: update => this.sample('pitch', update),
    roll: update => this.sample('roll', update),
  };

  constructor() {
    this.observe('pitch', this.showPitch);
    this.observe('roll', this.showRoll);
    this.animate('pitch');
    this.animate('roll');
  }

  ngOnDestroy(): void {
    stopTween(this.host.nativeElement, 'pitch');
    stopTween(this.host.nativeElement, 'roll');
  }

  /** Samples an axis's path, for its range of motion, once it is set and the axis shown; the data directive follows later path changes itself. */
  private observe(axis: Axis, shown: () => boolean): void {
    effect(() => {
      const path = this.paths()[PATH_KEYS[axis]]?.path;
      if (!shown() || !path) return;
      untracked(() => this.streams.observe(PATH_KEYS[axis], this.onUpdate[axis]));
    });
  }

  /** Keeps each value sent. It answers false: whether the path counts as stale is up to its reading. */
  private sample(axis: Axis, update: IPathUpdate): false {
    const value = update.data.value;
    if (typeof value === 'number' && Number.isFinite(value)) {
      const now = Date.now();
      this.samples[axis].update(list => [...list.filter(s => s.time > now - RANGE_WINDOW_MS), { time: now, value }]);
    }
    return false;
  }

  /** Moves the needles of one axis and its boat to the reading; nothing moves without one. */
  private animate(axis: Axis): void {
    afterRenderEffect(() => {
      const target = this.values[axis]();
      const duration = gaugeTweenMs(this.paths()[PATH_KEYS[axis]]?.sampleTime);
      if (target == null) return;
      untracked(() => tweenTo(this.host.nativeElement, axis, this.shown[axis], target, duration, interpolateValue, v => this.render(axis, v)));
    });
  }

  private render(axis: Axis, value: number): void {
    this.shown[axis] = value;
    const needles = this.needles();
    SCALES.forEach((s, i) => {
      const needle = needles[i]?.nativeElement;
      if (s.axis === axis && needle) s.turnNeedle(needle, value);
    });
    // Pitch: bow to the right, so bow up turns the side view anticlockwise. Roll: + leans the mast to starboard.
    // The boats stop at the arc ends with the needles, clear of the readings.
    const boat = (axis === 'pitch' ? this.sideBoat() : this.sternBoat())?.nativeElement;
    if (boat) rotate(boat, axis === 'pitch' ? -clamp(value, PITCH_SPAN) : clamp(value, ROLL_SPAN), 0, 0);
  }

  private readout(axis: Axis, label: string, positive: string, negative: string): IReadout {
    const value = this.values[axis]();
    const text = value == null ? '--' : formatNumber(Math.abs(value), 0);
    let side = '';
    if (value != null && this.config().gauge?.sideLabel !== false) {
      side = Math.round(Math.abs(value)) === 0 ? 'Level' : value > 0 ? positive : negative;
    }
    return { axis, label, value, text, side, reading: this.readings[axis]() };
  }

  /** Lowest and highest reading of the last minute, reverse option applied; null without a range. */
  private rangeOf(axis: Axis): [number, number] | null {
    const samples = this.samples[axis]();
    if (samples.length < 2) return null;
    const values = samples.map(s => s.value);
    const lo = Math.min(...values);
    const hi = Math.max(...values);
    if (hi <= lo) return null;
    const invert = this.config().gauge?.[axis === 'pitch' ? 'invertPitch' : 'invertRoll'];
    return invert ? [-hi, -lo] : [lo, hi];
  }
}

function clamp(value: number, limit: number): number {
  return Math.min(Math.max(value, -limit), limit);
}

function signed(value: number | null, invert: boolean | undefined): number | null {
  if (value === null || !Number.isFinite(value)) return null;
  return invert ? -value : value;
}
