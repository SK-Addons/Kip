import { Component, ElementRef, OnDestroy, WritableSignal, afterRenderEffect, computed, effect, inject, input, signal, untracked, viewChild, viewChildren } from '@angular/core';
import type { IWidgetPath, IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { WidgetStreamsDirective } from '../../core/directives/widget-streams.directive';
import { IPathUpdate } from '../../core/services/data.service';
import { ITheme } from '../../core/services/app-service';
import { formatFixed } from '../../core/utils/number-format.util';
import { paletteColorVar } from '../../core/utils/themeColors.utils';
import { gaugeTweenMs, interpolateValue, stopTween, tweenTo } from '../../core/utils/widget-tween.util';
import { DIAL_CX, DIAL_CY, polar, range, ringArc, rotate, ticks } from '../../widget-kit/gauges/dial-geometry';
import { WidgetLayoutComponent } from '../../widget-kit/layout/widget-layout/widget-layout.component';

type Axis = 'pitch' | 'roll';

interface IScaleLabel { x: number; y: number; text: string; }

/** One arc scale of the dial, in viewBox units of the 300 x 300 dial canvas. */
interface IArcScale {
  axis: Axis;
  /** Turn of the needle for a value of 0, in degrees on the dial. */
  centre: number;
  /** Way the needle turns for a positive value: 1 clockwise, -1 anticlockwise. */
  direction: 1 | -1;
  /** Half extent of the arc, in degrees of pitch or roll. */
  span: number;
  track: string;
  majorTicks: string;
  minorTicks: string;
  labels: IScaleLabel[];
  /** Roll arc only: a strip along the band's inner edge, port half and starboard half. */
  portStrip: string;
  starboardStrip: string;
}

/** Band of each arc scale: inner and outer radius. */
const R_IN = 102;
const R_OUT = 124;
/** Tick marks run outward from the band. */
const MAJOR_TICK = 8;
const MINOR_TICK = 4;
/** Numerals sit outside the ticks. */
const R_LABEL = 141;
/** Rounded ends of the bands. */
const BAND_CORNER = 5;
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
 */
function buildScale(axis: Axis, centre: number, direction: 1 | -1, span: number, labelStep: number | null): IArcScale {
  const values = range(-span, span + TICK_STEP / 2, TICK_STEP);
  const angles = (list: number[]) => list.map(v => centre + direction * v);
  const isMajor = (v: number) => Math.round(v) % (TICK_STEP * 2) === 0;
  const labels = values
    .filter(v => labelStep !== null && v !== 0 && Math.round(Math.abs(v)) % labelStep === 0)
    .map(v => {
      const [x, y] = polar(R_LABEL, centre + direction * v);
      return { x: Number(x.toFixed(2)), y: Number(y.toFixed(2)), text: String(Math.abs(Math.round(v))) };
    });
  return {
    axis,
    centre,
    direction,
    span,
    track: ringArc(R_IN, R_OUT, centre - span, centre + span, BAND_CORNER),
    // Out from the band: ticks() runs in from its radius.
    majorTicks: ticks(R_OUT + MAJOR_TICK, MAJOR_TICK, angles(values.filter(isMajor))),
    minorTicks: ticks(R_OUT + MINOR_TICK, MINOR_TICK, angles(values.filter(v => !isMajor(v)))),
    labels,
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
const SCALES: readonly IArcScale[] = [
  buildScale('roll', 0, 1, ROLL_SPAN, 20),
  buildScale('pitch', 90, -1, PITCH_SPAN, 10),
  buildScale('pitch', 270, -1, PITCH_SPAN, null),
];

/** Half extent of a numeral's ink (.numeral: 12px bold, two digits), to cut the viewBox at the numerals' edges. */
const NUMERAL_HALF_WIDTH = 7;
const NUMERAL_HALF_HEIGHT = 4.5;
/** The boats are drawn at this scale around the dial centre. */
const BOAT_SCALE = 0.75;
/** Bottom of the stern view's keel bulb, in boat units: its ellipse in the template (cy 46, ry 5). */
const STERN_KEEL_BOTTOM = 46 + 5;
/** Level line: across the dial, inside the bands. */
const LEVEL_HALF_WIDTH = R_IN - 6;
/** Room between the lowest point of a boat and the readings under it, in viewBox units. */
const READOUT_CLEARANCE = 16;
/** Lowest corner of the side view's rudder in the template, in boat units. */
const SIDE_RUDDER_HEEL: readonly [number, number] = [-81, 33];
/** Lowest point of the side view: its rudder heel with the bow at the top of the pitch arc. */
const SIDE_BOAT_LOWEST_Y = (() => {
  const turn = -PITCH_SPAN * Math.PI / 180;
  const [x, y] = SIDE_RUDDER_HEEL;
  return DIAL_CY + BOAT_SCALE * (x * Math.sin(turn) + y * Math.cos(turn));
})();

interface IView {
  box: string;
  /** Drawing height over width. */
  ratio: number;
  /** How far the readings under the boat go up into the drawing, in % of its width. */
  readoutLift: number;
}

/**
 * Room on each side of the drawing, between its outer ink and the tile padding: as much as the
 * right arc's numerals reach past the end of the pitch ticks.
 */
const SIDE_ROOM = Math.max(...SCALES.filter(s => s.axis === 'pitch').flatMap(s => s.labels).map(l => l.x - DIAL_CX))
  + NUMERAL_HALF_WIDTH - (R_OUT + MAJOR_TICK);

/**
 * The viewBox for the axes shown, cut to the edges of what is drawn (numerals, pitch ticks, level
 * line and boats) with the same room on both sides, whatever is shown, so the dial sits as far
 * from the tile edge left or right. The readings under the boat keep their clearance from the
 * lowest boat.
 */
function buildView(showPitch: boolean, showRoll: boolean): IView {
  const labels = SCALES.filter(s => (s.axis === 'pitch' ? showPitch : showRoll)).flatMap(s => s.labels);
  const ticks = showPitch ? R_OUT + MAJOR_TICK : 0;
  const reach = (side: 1 | -1) => Math.max(LEVEL_HALF_WIDTH, ticks,
    ...labels.filter(l => side * (l.x - DIAL_CX) > 0).map(l => side * (l.x - DIAL_CX) + NUMERAL_HALF_WIDTH));
  const left = DIAL_CX - reach(-1) - SIDE_ROOM;
  const width = reach(-1) + reach(1) + 2 * SIDE_ROOM;
  const top = Math.min(...labels.map(l => l.y)) - NUMERAL_HALF_HEIGHT;
  const sternKeel = showRoll ? DIAL_CY + STERN_KEEL_BOTTOM * BOAT_SCALE : -Infinity;
  const bottom = Math.max(sternKeel, ...labels.map(l => l.y + NUMERAL_HALF_HEIGHT));
  const lowestBoat = Math.max(sternKeel, showPitch ? SIDE_BOAT_LOWEST_Y : -Infinity);
  return {
    box: [left, top, width, bottom - top].map(v => v.toFixed(2)).join(' '),
    ratio: (bottom - top) / width,
    readoutLift: (bottom - lowestBoat - READOUT_CLEARANCE) / width * 100,
  };
}

/** Needle across a band, drawn at 12 o'clock; the tween turns it about the dial centre. */
const NEEDLE = `M${DIAL_CX} ${DIAL_CY - R_IN - 2}L${DIAL_CX} ${DIAL_CY - R_OUT + 2}`;
/** Bands are drawn around (0, 0); the boats too, at their scale. */
const CENTRE_TRANSFORM = `translate(${DIAL_CX} ${DIAL_CY})`;
const BOAT_TRANSFORM = `${CENTRE_TRANSFORM} scale(${BOAT_SCALE})`;
/** Path key of each axis. */
const PATH_KEYS: Record<Axis, string> = { pitch: 'gaugePitchPath', roll: 'gaugeRollPath' };

/** One reading with the samples of the recent range of motion. */
interface ISample { time: number; value: number; }

/** One reading as shown: its label, value and side word. */
interface IReadout { axis: Axis; label: string; value: number | null; text: string; side: string; }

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
  imports: [WidgetLayoutComponent],
  host: {
    '[style.--pitch-roll-dim]': 'dimColor()',
    '[style.--pitch-roll-dimmer]': 'dimmerColor()',
    '[style.--pitch-roll-dial-ratio]': 'view().ratio',
    '[style.--pitch-roll-readout-lift]': 'view().readoutLift',
  }
})
export class WidgetHorizonComponent implements OnDestroy {
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  public static readonly DEFAULT_CONFIG: IWidgetSvcConfig = {
    supportAutomaticHistoricalSeries: true,
    displayName: 'Pitch & Heel',
    filterSelfPaths: true,
    paths: {
      gaugePitchPath: {
        description: 'Attitude Pitch Data',
        path: 'self.navigation.attitude.pitch',
        source: 'default',
        pathType: 'number',
        pathRequired: false,
        isPathConfigurable: false,
        showPathSkUnitsFilter: false,
        pathSkUnitsFilter: 'rad',
        convertUnitTo: 'deg',
        sampleTime: 1000
      },
      gaugeRollPath: {
        description: 'Attitude Roll Data',
        path: 'self.navigation.attitude.roll',
        source: 'default',
        pathType: 'number',
        pathRequired: false,
        isPathConfigurable: false,
        showPathSkUnitsFilter: false,
        pathSkUnitsFilter: 'rad',
        convertUnitTo: 'deg',
        sampleTime: 1000
      }
    },
    gauge: {
      type: 'horizon',
      showPitch: true,
      showRoll: true,
      readoutPosition: 'bottom',
      sideLabel: true,
      invertPitch: false,
      invertRoll: false
    },
    color: 'contrast',
    enableTimeout: false,
    dataTimeout: 5
  };

  private readonly runtime = inject(WidgetRuntimeDirective);
  private readonly streams = inject(WidgetStreamsDirective);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly config = computed<IWidgetSvcConfig>(() => this.runtime.options() ?? WidgetHorizonComponent.DEFAULT_CONFIG);
  private readonly paths = computed(() => (this.config().paths as Record<string, IWidgetPath> | undefined) ?? {});

  protected readonly scales = SCALES;
  protected readonly needlePath = NEEDLE;
  protected readonly centreTransform = CENTRE_TRANSFORM;
  protected readonly boatTransform = BOAT_TRANSFORM;
  /** Level reference line, across the dial inside the bands. */
  protected readonly levelLine = `M${DIAL_CX - LEVEL_HALF_WIDTH} ${DIAL_CY}H${DIAL_CX + LEVEL_HALF_WIDTH}`;

  private readonly needles = viewChildren<ElementRef<SVGPathElement>>('needle');
  private readonly sideBoat = viewChild<ElementRef<SVGGElement>>('sideBoat');
  private readonly sternBoat = viewChild<ElementRef<SVGGElement>>('sternBoat');

  /** Readings as received, converted to degrees; null until one arrives or while the path sends none. */
  private readonly raw: Record<Axis, WritableSignal<number | null>> = { pitch: signal(null), roll: signal(null) };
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

  protected readonly displayName = computed(() => this.config().displayName ?? '');
  protected readonly colorRole = computed(() => this.config().color ?? 'contrast');
  protected readonly dimColor = computed(() => paletteColorVar(this.colorRole(), 'dim'));
  protected readonly dimmerColor = computed(() => paletteColorVar(this.colorRole(), 'dimmer'));

  /** Readings with the reverse options applied: + is bow up for pitch, starboard down for roll. */
  private readonly reading: Record<Axis, () => number | null> = {
    pitch: computed(() => this.signed(this.raw.pitch(), this.config().gauge?.invertPitch)),
    roll: computed(() => this.signed(this.raw.roll(), this.config().gauge?.invertRoll)),
  };

  /**
   * Readings shown, pitch then heel. Values without sign, as on the arcs: the side word after them
   * gives the direction, like the Level gauge's (Port / Stbd / Level). Level when the shown value is zero.
   */
  protected readonly readouts = computed<IReadout[]>(() => {
    const out: IReadout[] = [];
    if (this.showPitch()) out.push(this.readout('pitch', 'Pitch', 'Up', 'Down'));
    if (this.showRoll()) out.push(this.readout('roll', 'Heel', 'Stbd', 'Port'));
    return out;
  });

  /** Range of motion band of each scale, in scale order; empty while there is no range to show. */
  protected readonly rangeArcs = computed(() => SCALES.map(s => {
    const range = this.rangeOf(s.axis);
    if (!range) return '';
    const [lo, hi] = range.map(v => s.centre + s.direction * clamp(v, s.span));
    return ringArc(R_IN, R_OUT, lo, hi);
  }));

  /** Scales shown, in scale order: each goes with its axis option. */
  protected readonly scaleVisible = computed(() => SCALES.map(s => (s.axis === 'pitch' ? this.showPitch() : this.showRoll())));

  /** Needles of each scale show only with a reading (inside a hidden scale, they stay hidden). */
  protected readonly needleVisible = computed(() => SCALES.map(s => this.reading[s.axis]() != null));

  /** One update handler per axis, the same each time, so observing again is a no-op for the streams. */
  private readonly onUpdate: Record<Axis, (update: IPathUpdate) => void> = {
    pitch: update => this.receive('pitch', update),
    roll: update => this.receive('roll', update),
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

  /** Observes an axis's path once it is set and the axis shown; the streams directive follows later path changes itself. */
  private observe(axis: Axis, shown: () => boolean): void {
    effect(() => {
      const path = this.paths()[PATH_KEYS[axis]]?.path;
      if (!shown() || !path) return;
      untracked(() => this.streams.observe(PATH_KEYS[axis], this.onUpdate[axis]));
    });
  }

  private receive(axis: Axis, update: IPathUpdate): void {
    const value = update?.data?.value;
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      this.raw[axis].set(null);
      return;
    }
    this.raw[axis].set(value);
    const now = Date.now();
    this.samples[axis].update(list => [...list.filter(s => s.time > now - RANGE_WINDOW_MS), { time: now, value }]);
  }

  /** Moves the needles of one axis and its boat to the reading; nothing moves without one. */
  private animate(axis: Axis): void {
    afterRenderEffect(() => {
      const target = this.reading[axis]();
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
      if (s.axis === axis && needle) rotate(needle, s.centre + s.direction * clamp(value, s.span), DIAL_CX, DIAL_CY);
    });
    // Pitch: bow to the right, so bow up turns the side view anticlockwise. Roll: + leans the mast to starboard.
    // The boats stop at the arc ends with the needles, clear of the readings.
    const boat = (axis === 'pitch' ? this.sideBoat() : this.sternBoat())?.nativeElement;
    if (boat) rotate(boat, axis === 'pitch' ? -clamp(value, PITCH_SPAN) : clamp(value, ROLL_SPAN), 0, 0);
  }

  private readout(axis: Axis, label: string, positive: string, negative: string): IReadout {
    const value = this.reading[axis]();
    const text = value == null ? '--' : formatFixed(Math.abs(value));
    let side = '';
    if (value != null && this.config().gauge?.sideLabel !== false) {
      side = Number(text) === 0 ? 'Level' : value > 0 ? positive : negative;
    }
    return { axis, label, value, text, side };
  }

  private signed(value: number | null, invert: boolean | undefined): number | null {
    if (value == null) return null;
    return invert ? -value : value;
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
