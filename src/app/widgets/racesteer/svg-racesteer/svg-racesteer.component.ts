import { afterNextRender, ChangeDetectorRef, Component, ElementRef, input, viewChild, signal, effect, computed, untracked, OnDestroy, inject } from '@angular/core';
import { interpolateRgb } from 'd3-interpolate';
import { combine, liveValue, readingText, type Reading } from '../../../widget-kit/runtime/widget-reading';
import { StaleGroupDirective } from '../../../widget-kit/stale/stale-group.directive';
import { StaleReadingDirective } from '../../../widget-kit/stale/stale-reading.directive';
import { textWidthEm, unitWidthEm, widgetCardPadding } from '../../../widget-kit/text/text.util';
import { angleTurn, interpolateAngle, normalizeAngle } from '../../../core/utils/angle.util';
import { interpolateValue, stopTween, tweenTo, tweenValue } from '../../../widget-kit/gauges/tween.util';
import { ringArc, rotate } from '../../../widget-kit/gauges/dial-geometry';
import { CORNER_HEIGHT_EM, cornerWidthEm, digitMask, largestFit } from '../../../widget-kit/gauges/corner-readout';

/** Wind sector edges and middle, in degrees. */
interface ISectorAngles { min: number; mid: number; max: number; }

/** Elements turned about the dial centre. */
type TurningElement = 'dial' | 'twa' | 'wpt' | 'tack' | 'set';

/** Corner readout widths in value font sizes, by corner. */
interface ICornerWidths { speed: number; tack: number; tws: number; wpt: number; }

/** Tween name, the same for every animated element. */
const TWEEN = 'racesteer';

/** Drawing: dial centre (see the template). */
const CENTER_X = 600;
const CENTER_Y = 620;
/** Polar speed line: from the centre (ratio 0) up to this y (ratio 1). */
const SPEED_LINE_TOP = 166;

/** Sub line under the value (WPT VMG heading): font size, and the extra height it adds. */
const CORNER_SUB_SIZE_EM = 0.32;
const CORNER_SUB_EM = CORNER_SUB_SIZE_EM + 0.07;

/** Heading text box (line-height 1, Roboto): baseline and top of the digits, in ems from the box top. */
const HEADING_BASELINE_EM = 0.84;
const HEADING_DIGIT_TOP_EM = 0.13;
/** Space in px between the heading's baseline and the dial. */
const HEADING_DIAL_GAP = 5;
/** Heading size: this many times the corner values, within these shares of the tile's shorter side. */
const HEADING_TO_CORNER = 1.2;
/** Size of the T (true) after a bearing's degree sign (see .true-ref). */
const TRUE_REF_SIZE_EM = 0.4;
/** The same T in the small bearing line of the WPT VMG corner. */
const SUB_REF_SIZE_EM = 0.7;
const HEADING_MIN_SHARE = 0.09;
const HEADING_MAX_SHARE = 0.2;

/**
 * Tile layout in px: readout padding, heading size, the band above the dial kept for the heading,
 * the dial's radius and centre, and the top of the heading box (just above the dial).
 */
interface ILayout { width: number; height: number; pad: number; headingSize: number; band: number; dialRadius: number; dialCenterY: number; headingTop: number; }

/** A bearing as text, 0 to 359; `--` without one. */
function bearingText(bearing: number | null): string {
  return bearing === null ? '--' : normalizeAngle(Math.round(bearing)).toString();
}

@Component({
  selector: 'svg-racesteer',
  templateUrl: './svg-racesteer.component.svg',
  styleUrl: './svg-racesteer.component.scss',
  imports: [StaleReadingDirective, StaleGroupDirective],
})
export class SvgRacesteerComponent implements OnDestroy {
  protected readonly rotatingDial = viewChild.required<ElementRef<SVGGElement>>('rotatingDial');
  protected readonly twaIndicator = viewChild.required<ElementRef<SVGGElement>>('twaIndicator');
  protected readonly wptIndicator = viewChild.required<ElementRef<SVGGElement>>('wptIndicator');
  protected readonly setIndicator = viewChild.required<ElementRef<SVGGElement>>('setIndicator');
  protected readonly tackIndicator = viewChild.required<ElementRef<SVGGElement>>('tackIndicator');
  private readonly portLayline = viewChild.required<ElementRef<SVGPathElement>>('portLayline');
  private readonly stbdLayline = viewChild.required<ElementRef<SVGPathElement>>('stbdLayline');
  private readonly portSector = viewChild.required<ElementRef<SVGPathElement>>('portSector');
  private readonly stbdSector = viewChild.required<ElementRef<SVGPathElement>>('stbdSector');
  private readonly speedLine = viewChild.required<ElementRef<SVGLineElement>>('speedLine');
  private readonly speedTip = viewChild.required<ElementRef<SVGPolygonElement>>('speedTip');

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly changeDetector = inject(ChangeDetectorRef);
  /** Tile size in px, from a ResizeObserver. */
  private readonly tileSize = signal({ width: 0, height: 0 });
  private resizeObserver: ResizeObserver | null = null;

  // The heading and the corner readouts are readings: a stale one keeps its last value, under the mask. The
  // others are on the dial, and null without live data.
  protected readonly heading = input.required<Reading<number>>();
  protected readonly tackTrue = input.required<Reading<number>>();
  protected readonly polarSpeedRatio = input.required<number | null>();
  protected readonly boatSpeed = input.required<Reading<number>>();
  /** True wind, as an angle to the bow. */
  protected readonly trueWindAngle = input.required<number | null>();
  protected readonly trueWindSpeed = input.required<Reading<number>>();
  /** Short unit symbols, e.g. 'kn'. */
  protected readonly vmgUnit = input<string>('');
  protected readonly driftUnit = input<string>('');
  /** Corner readouts shown: TWS (top left), boat speed (top right), Tack / Gybe (bottom left),
   *  waypoint VMG (bottom right, also needs the waypoint). */
  protected readonly twsEnabled = input<boolean>(true);
  protected readonly speedEnabled = input<boolean>(true);
  protected readonly tackEnabled = input<boolean>(true);
  protected readonly waypointVmgEnabled = input<boolean>(true);
  protected readonly waypointVmgShown = computed(() => this.waypointEnabled() && this.waypointVmgEnabled());
  protected readonly laylineEnabled = input<boolean>(true);
  protected readonly windSectorEnabled = input<boolean>(true);
  protected readonly targetAngle = input.required<number | null>();
  protected readonly optimalWindAngle = input.required<number | null>();
  protected readonly targetVMG = input.required<number | null>();
  protected readonly VMG = input.required<number | null>();
  protected readonly driftEnabled = input.required<boolean>();
  /** Compass direction the current sets to, and its speed. */
  protected readonly driftSet = input<number | null>(null);
  protected readonly driftFlow = input<number | null>(null);
  protected readonly waypointEnabled = input.required<boolean>();
  /** True waypoint bearing (readout; the marker is drawn relative to the heading); no value without a waypoint. */
  protected readonly waypointBearing = input.required<Reading<number>>();
  protected readonly vmgToWaypoint = input.required<Reading<number>>();
  protected readonly trueWindMinHistoric = input<number | undefined>();
  protected readonly trueWindMidHistoric = input<number | undefined>();
  protected readonly trueWindMaxHistoric = input<number | undefined>();
  protected readonly gradianColor = input.required<{ start: string; stop: string }>();

  /** Angle each element is drawn at now; null while it is not shown, so it is then drawn at once, not swept in. */
  private readonly shown: Record<TurningElement, number | null> = { dial: null, twa: null, wpt: null, tack: null, set: null };
  /** Latest true wind marker angle (relative to the heading): the laylines are drawn either side of it. */
  private twaAngle: number | null = null;

  protected readonly text = readingText;
  protected readonly headingValue = computed(() => bearingText(this.heading().value));
  protected readonly waypointBearingText = computed(() => bearingText(this.waypointBearing().value));
  /** The heading what is on the dial is placed from; null without live data: what needs it is then hidden. */
  protected readonly liveHeading = computed(() => liveValue(this.heading()));
  protected readonly hasLiveHeading = computed(() => this.liveHeading() !== null);
  /** To the degree, as the heading: a smaller change does not start the marker's animation again. */
  private readonly waypointMarkerBearing = computed(() => Math.round(liveValue(this.waypointBearing()) ?? NaN));
  /**
   * Heading the dial is turned to. A marker set to a compass direction (waypoint, current) is drawn at its
   * angle to this heading, so it follows it too.
   */
  private readonly dialHeading = computed(() => Math.round(this.liveHeading() ?? 0));
  /** Colour scale from the theme's start (ratio 0) to stop (ratio 1) colours. */
  private readonly colorScale = computed(() => {
    const { start, stop } = this.gradianColor();
    return interpolateRgb(start, stop);
  });

  /** Turn to the heading of the other tack. */
  protected readonly nextTargetDirection = computed(() =>
    combine([this.tackTrue(), this.heading()], (tack: number, heading: number) => Math.abs(angleTurn(tack, heading))));
  protected windAnglePerformanceRatioColor = computed(() => {
    const optimal = this.optimalWindAngle();
    const target = this.targetAngle();
    if (optimal == null || target == null) return this.gradianColor().start;
    return this.ratioColor(1 - Math.abs(optimal - target) / 180);
  });
  protected targetVMGOffset = computed(() => {
    const VMG = this.VMG();
    const targetVMG = this.targetVMG();
    return readingText(VMG == null || targetVMG == null ? null : VMG - targetVMG, 1);
  });
  protected targetVMGOffsetRatioColor = computed(() => {
    const vmg = this.VMG();
    const target = this.targetVMG();
    // No usable target (missing or zero): plain contrast colour rather than an undefined blend.
    if (vmg == null || target == null || !(target > 0)) return 'var(--kip-contrast-color)';
    return this.ratioColor(vmg / target);
  });
  /** Boat speed readout colour: the polar ratio's, as the speed line's. */
  protected readonly polarColor = computed(() => {
    const ratio = this.polarSpeedRatio();
    return ratio == null ? 'var(--kip-contrast-color)' : this.ratioColor(ratio);
  });
  protected readonly waypointActive = computed(() => this.hasLiveHeading() && this.waypointEnabled() && Number.isFinite(this.waypointMarkerBearing()));
  protected readonly laylinesVisible = computed(() => this.laylineEnabled() && this.trueWindAngle() != null && this.targetAngle() != null);
  protected readonly driftVisible = computed(() => this.driftEnabled() && this.driftFlow() != null);
  protected readonly driftArrowVisible = computed(() => this.driftVisible() && this.hasLiveHeading() && this.driftSet() != null);

  // Laylines, wind sectors and the speed line: written to the DOM by the tweens (tween.util),
  // not bound in the template. Shown values are null when not drawn.
  private readonly laylineShown: { port: number | null; stbd: number | null } = { port: null, stbd: null };
  /** Layline angles last asked for, to skip unchanged updates. */
  private laylineTarget: { port: number; stbd: number } | null = null;
  private sectorShown: ISectorAngles | null = null;
  /** Sector angles last asked for: a target angle change alone redraws them at once. */
  private sectorTarget: ISectorAngles | null = null;
  protected readonly sectorsVisible = signal(false);
  private speedRatioShown: number | null = null;

  /** Standard tile padding (--kip-widget-card-padding). */
  private readonly cardPad = widgetCardPadding();
  private readonly RADIUS = 540;
  private readonly ANIMATION_DURATION = 1000;

  /** Width of the degree sign and the T after the heading's digits, in heading ems. */
  protected readonly headingSuffixEm = computed(() => unitWidthEm('°') + (0.05 + textWidthEm('T')) * TRUE_REF_SIZE_EM);

  /**
   * Heading and corner sizes. The heading is HEADING_TO_CORNER times the corner values, as large as
   * that allows: a larger heading takes a taller band above the dial (smaller dial) and leaves the
   * top corners less room beside it, so the largest heading that still keeps the ratio is searched.
   */
  private readonly sizing = computed<{ layout: ILayout; corner: number }>(() => {
    const { width, height } = this.tileSize();
    const min = Math.min(width, height);
    const widths = this.cornerWidths();
    // Heading half width in heading ems: digits centred, then the degree sign and T on one side.
    const headingHalfEm = textWidthEm('888', 'bold') / 2 + this.headingSuffixEm();
    const sizeFor = (headingSize: number) => {
      const layout = this.layoutFor(width, height, headingSize);
      return { layout, corner: this.cornerSizeFor(layout, widths, headingHalfEm) };
    };
    let lo = min * HEADING_MIN_SHARE, hi = min * HEADING_MAX_SHARE;
    // No corner readouts: nothing to keep the ratio with, the heading takes its largest size.
    if (!this.speedEnabled() && !this.tackEnabled() && !this.twsEnabled() && !this.waypointVmgShown()) return sizeFor(hi);
    let best = sizeFor(lo);
    for (let i = 0; i < 14; i++) {
      const mid = (lo + hi) / 2;
      const s = sizeFor(mid);
      if (mid <= s.corner * HEADING_TO_CORNER) { lo = mid; best = s; } else hi = mid;
    }
    return best;
  });
  protected readonly layout = computed(() => this.sizing().layout);
  /** Corner readout size (value font size, px), the same for the four corners. */
  protected readonly cornerSize = computed(() => this.sizing().corner);

  /**
   * Tile layout for a heading size. The heading's digits and the dial below them are one block: it
   * fills the tile's height with the standard tile padding left above the digits and below the dial. In a
   * narrow tile the width limits the dial, which is then centred in the room under the band; the
   * heading stays just above it.
   */
  private layoutFor(width: number, height: number, size: number): ILayout {
    const pad = this.cardPad;
    const headingSize = Math.round(size);
    const band = pad + headingSize * (HEADING_BASELINE_EM - HEADING_DIGIT_TOP_EM) + HEADING_DIAL_GAP;
    const dialRoom = height - band - pad;
    const dialRadius = Math.max(0, Math.min(width - 2 * pad, dialRoom) / 2);
    const dialCenterY = band + dialRoom / 2;
    const headingTop = dialCenterY - dialRadius - HEADING_DIAL_GAP - headingSize * HEADING_BASELINE_EM;
    return { width, height, pad, headingSize, band, dialRadius, dialCenterY, headingTop };
  }

  // Corner values with every digit as 8: the widths below read these, so they only rerun when a
  // value's digit pattern changes, not on every value.
  private readonly boatSpeedMask = computed(() => digitMask(this.boatSpeed().value, 1));
  private readonly trueWindSpeedMask = computed(() => digitMask(this.trueWindSpeed().value, 1));
  private readonly vmgToWaypointMask = computed(() => digitMask(this.vmgToWaypoint().value, 1));

  /** Corner readout widths (value ems), measured once per digit pattern; the sizing searches reuse them. */
  private readonly cornerWidths = computed<ICornerWidths>(() => ({
    speed: cornerWidthEm('Speed', this.boatSpeedMask(), this.boatSpeed().unit),
    tack: cornerWidthEm('Tack / Gybe', '888', '°'),
    tws: cornerWidthEm('TWS', this.trueWindSpeedMask(), this.trueWindSpeed().unit),
    wpt: Math.max(cornerWidthEm('WPT VMG', this.vmgToWaypointMask(), this.vmgToWaypoint().unit),
      (textWidthEm('BRG 888°') + (0.05 + textWidthEm('T')) * SUB_REF_SIZE_EM) * CORNER_SUB_SIZE_EM),
  }));

  /**
   * Corner readout size for a layout: the largest that fits in every shown corner of the tile,
   * without reaching the dial, the heading or the middle of the tile (so readouts never overlap).
   * Widths are measured on the text with every digit as 8, so the size doesn't jump as values change.
   */
  private cornerSizeFor(layout: ILayout, widths: ICornerWidths, headingHalfEm: number): number {
    // Tack / Gybe takes the WPT VMG corner's height, so their titles and values line up.
    const bottomHeight = CORNER_HEIGHT_EM + (this.waypointVmgShown() ? CORNER_SUB_EM : 0);
    const sizes: number[] = [];
    if (this.speedEnabled()) sizes.push(this.fitCorner(layout, true, widths.speed, CORNER_HEIGHT_EM, headingHalfEm));
    if (this.tackEnabled()) sizes.push(this.fitCorner(layout, false, widths.tack, bottomHeight, headingHalfEm));
    if (this.twsEnabled()) sizes.push(this.fitCorner(layout, true, widths.tws, CORNER_HEIGHT_EM, headingHalfEm));
    if (this.waypointVmgShown()) sizes.push(this.fitCorner(layout, false, widths.wpt, bottomHeight, headingHalfEm));
    return sizes.length ? Math.min(...sizes) : 0;
  }

  /** Turns an element about the dial centre to `angle`, animated from where it is drawn (shortest way round). */
  private turn(key: TurningElement, element: Element, angle: number): void {
    tweenTo(element, TWEEN, this.shown[key], normalizeAngle(angle), this.ANIMATION_DURATION, interpolateAngle, a => {
      this.shown[key] = a;
      rotate(element, a, CENTER_X, CENTER_Y);
    });
  }

  /** Turns a marker to its angle while it is shown. Hidden or without an angle (NaN), it is stopped: the next angle is drawn at once. */
  private placeMarker(key: TurningElement, marker: ElementRef<SVGElement>, isShown: boolean, angle: number): void {
    if (isShown && Number.isFinite(angle)) {
      this.turn(key, marker.nativeElement, Math.round(angle));
      return;
    }
    stopTween(marker.nativeElement, TWEEN);
    this.shown[key] = null;
  }

  constructor() {
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(entries => {
        const box = entries[0]?.contentRect;
        if (!box) return;
        this.tileSize.set({ width: box.width, height: box.height });
        // Drawn now, before the browser paints: at the next change detection, the first image has the wrong size.
        this.changeDetector.detectChanges();
      });
      afterNextRender(() => this.resizeObserver?.observe(this.host.nativeElement));
    }

    effect(() => {
      const dialHeading = this.dialHeading();
      const isTurning = this.hasLiveHeading();
      untracked(() => {
        const dial = this.rotatingDial().nativeElement;
        if (isTurning) {
          this.turn('dial', dial, -dialHeading);
          return;
        }
        // Without heading data, the dial has no labels. The next heading is drawn at once, as its markers are.
        stopTween(dial, TWEEN);
        rotate(dial, 0, CENTER_X, CENTER_Y);
        this.shown.dial = null;
      });
    });

    effect(() => {
      // target angle path automatically switches between tack and Gybe angles calculations. No need to use dedicated beat and gybe angle paths
      const targetAngle = this.targetAngle() ?? NaN;

      untracked(() => {
        this.placeMarker('tack', this.tackIndicator(), true, targetAngle);
        this.updateLaylines();
      });
    });

    // Waypoint marker: in the fixed indicator layer, so drawn relative to the heading; it follows
    // heading changes as well as bearing changes.
    effect(() => {
      const isShown = this.waypointActive();
      const bearing = this.waypointMarkerBearing();
      const dialHeading = this.dialHeading();

      untracked(() => this.placeMarker('wpt', this.wptIndicator(), isShown, bearing - dialHeading));
    });

    effect(() => {
      const trueWindAngle = this.trueWindAngle() ?? NaN;

      untracked(() => {
        this.placeMarker('twa', this.twaIndicator(), true, trueWindAngle);
        this.twaAngle = Number.isFinite(trueWindAngle) ? Math.round(trueWindAngle) : null;
        this.updateLaylines();
      });
    });

    // Polar speed line: its length and colour follow the ratio; a theme change recolours it at once.
    effect(() => {
      const ratio = this.polarSpeedRatio();
      this.colorScale();

      untracked(() => {
        if (ratio == null) return this.hideSpeedLine();
        // Drawn again after no ratio: show the line (hidden by hideSpeedLine()) before it moves.
        if (this.speedRatioShown === null) {
          this.speedLine().nativeElement.style.display = '';
          this.speedTip().nativeElement.style.display = '';
        }
        tweenTo(this.speedLine().nativeElement, TWEEN, this.speedRatioShown, this.clampRatio(ratio), this.ANIMATION_DURATION,
          interpolateValue, r => this.drawSpeedLine(r));
      });
    });

    effect(() => {
      const isShown = this.driftArrowVisible();
      const driftSet = this.driftSet() ?? NaN;
      const dialHeading = this.dialHeading();

      untracked(() => this.placeMarker('set', this.setIndicator(), isShown, driftSet - dialHeading));
    });

    // Wind sectors follow the historic wind and the target angle, and need both; they sit on the compass card, so
    // heading changes turn them with it.
    effect(() => {
      const enabled = this.windSectorEnabled();
      const min = this.trueWindMinHistoric();
      const mid = this.trueWindMidHistoric();
      const max = this.trueWindMaxHistoric();
      const targetAngle = this.targetAngle();

      untracked(() => {
        if (!enabled || min == null || mid == null || max == null || targetAngle == null) {
          stopTween(this.portSector().nativeElement, TWEEN);
          this.sectorsVisible.set(false);
          // Shown again later: draw at the new wind at once, not sweeping from the old one.
          this.sectorShown = null;
          this.sectorTarget = null;
          return;
        }
        this.sectorsVisible.set(true);
        this.drawWindSectors({ min, mid, max });
      });
    });
  }

  /** Laylines: either side of the true wind, half the target angle away. Without one of them they are hidden, then drawn at once. */
  private updateLaylines(): void {
    const targetAngle = this.targetAngle();
    if (this.twaAngle == null || targetAngle == null) {
      stopTween(this.portLayline().nativeElement, TWEEN);
      stopTween(this.stbdLayline().nativeElement, TWEEN);
      this.laylineShown.port = null;
      this.laylineShown.stbd = null;
      this.laylineTarget = null;
      return;
    }
    const half = Math.round(targetAngle) / 2;
    const port = normalizeAngle(this.twaAngle - half);
    const stbd = normalizeAngle(this.twaAngle + half);
    if (this.laylineTarget?.port === port && this.laylineTarget.stbd === stbd) return;
    this.laylineTarget = { port, stbd };

    this.animateLayline('port', port);
    this.animateLayline('stbd', stbd);
  }

  /** Animates a layline to an angle from where it is drawn (shortest way round), or draws it at once the first time. */
  private animateLayline(side: 'port' | 'stbd', to: number): void {
    const el = (side === 'port' ? this.portLayline() : this.stbdLayline()).nativeElement;
    tweenTo(el, TWEEN, this.laylineShown[side], to, this.ANIMATION_DURATION, interpolateAngle, a => {
      this.laylineShown[side] = a;
      el.setAttribute('d', this.laylinePath(a));
    });
  }

  /** Straight line from the dial centre out to the layline radius, at an angle. */
  private laylinePath(angleDeg: number): string {
    const radian = (angleDeg * Math.PI) / 180;
    const x = Math.floor(this.RADIUS * Math.sin(radian) + CENTER_X);
    const y = Math.floor((this.RADIUS * Math.cos(radian) * -1) + CENTER_Y);
    return `M ${CENTER_X},${CENTER_Y} L ${x},${y}`;
  }

  /**
   * Draws both wind sectors (they share their angles) at the historic wind: animated from where they
   * are drawn when the wind moved, at once when drawn the first time or when only the target angle
   * (their offset) changed.
   */
  private drawWindSectors(to: ISectorAngles): void {
    const prev = this.sectorTarget;
    const windMoved = prev == null || prev.min !== to.min || prev.mid !== to.mid || prev.max !== to.max;
    this.sectorTarget = to;
    const from = this.sectorShown;
    const animate = windMoved && from != null;
    // Each angle moves the short way round (359 -> 1 turns +2, not -358), so a sector crossing
    // north never sweeps the whole dial while it animates.
    const at = (t: number): ISectorAngles => from == null || t >= 1 ? to : {
      min: from.min + angleTurn(from.min, to.min) * t,
      mid: from.mid + angleTurn(from.mid, to.mid) * t,
      max: from.max + angleTurn(from.max, to.max) * t,
    };
    const port = this.portSector().nativeElement;
    const stbd = this.stbdSector().nativeElement;
    tweenValue(port, TWEEN, animate ? (t => t) : () => 1, animate ? this.ANIMATION_DURATION : 0, t => {
      const state = at(t);
      this.sectorShown = state;
      port.setAttribute('d', this.sectorPath(state, true));
      stbd.setAttribute('d', this.sectorPath(state, false));
    });
  }

  /**
   * Wind sector wedge from the dial centre between its min and max angles, half the target angle
   * to port or starboard, drawn with the shared ringArc (d3-shape) in the group translated to the
   * dial centre. The edges are unwrapped around the middle angle so a sector crossing north is
   * drawn the short way.
   */
  private sectorPath(state: ISectorAngles, isPort: boolean): string {
    const offset = (Number(this.targetAngle()) || 0) / 2 * (isPort ? -1 : 1);
    const mid = normalizeAngle(state.mid + offset);
    const edge = (a: number) => mid + angleTurn(mid, normalizeAngle(a + offset));
    return ringArc(0, this.RADIUS, edge(state.min), edge(state.max));
  }

  /** No polar ratio: no speed line, and the next ratio is drawn at once rather than grown to. */
  private hideSpeedLine(): void {
    stopTween(this.speedLine().nativeElement, TWEEN);
    this.speedRatioShown = null;
    this.speedLine().nativeElement.style.display = 'none';
    this.speedTip().nativeElement.style.display = 'none';
  }

  /** Draws the polar speed line and its tip at a ratio (0 to 1), in the ratio's colour. */
  private drawSpeedLine(ratio: number): void {
    this.speedRatioShown = ratio;
    const tipY = CENTER_Y - (CENTER_Y - SPEED_LINE_TOP) * ratio;
    const color = this.ratioColor(ratio);
    const line = this.speedLine().nativeElement;
    const tip = this.speedTip().nativeElement;
    line.setAttribute('y2', tipY.toFixed(1));
    line.style.stroke = color;
    tip.setAttribute('points', `${CENTER_X},${(tipY - 30).toFixed(1)} ${CENTER_X - 20},${tipY.toFixed(1)} ${CENTER_X + 20},${tipY.toFixed(1)}`);
    tip.style.fill = color;
    tip.style.stroke = color;
  }

  /** Colour between the theme's start (ratio 0) and stop (ratio 1) colours. */
  private ratioColor(ratio: number): string {
    return this.colorScale()(this.clampRatio(ratio));
  }

  /** Ratio clamped to 0-1; a missing or non-finite ratio (e.g. from a zero target) is 0. */
  private clampRatio(ratio: number | null | undefined): number {
    return Number.isFinite(ratio) ? Math.max(0, Math.min(1, ratio as number)) : 0;
  }

  /**
   * Largest font size (px) for a corner readout `widthEm` value-ems wide and `heightEm` tall: its
   * box, set `pad` in from the corner, must stay `pad` clear of the dial circle, of the heading
   * (top corners) and of the tile's middle lines. Left and right corners have the same room.
   */
  private fitCorner(layout: ILayout, top: boolean, widthEm: number, heightEm: number, headingHalfEm: number): number {
    const { width, height, pad, headingSize, dialRadius, dialCenterY, headingTop } = layout;
    if (!width || !height) return 0;
    const cx = width / 2;
    // Dial centre measured from the corner's own edge (top or bottom).
    const cy = top ? dialCenterY : height - dialCenterY;
    const r = dialRadius + pad;
    const headingHalf = headingHalfEm * headingSize;
    return largestFit(height, size => {
      const x2 = pad + widthEm * size, y2 = pad + heightEm * size;
      if (x2 > cx - pad / 2 || y2 > height / 2 - pad / 2) return false;
      if (top && y2 > headingTop + headingSize * HEADING_DIGIT_TOP_EM - pad && x2 > cx - headingHalf - pad) return false;
      // Nearest point of the box to the dial centre must be outside the dial.
      const nx = Math.min(Math.max(cx, pad), x2), ny = Math.min(Math.max(cy, pad), y2);
      return Math.hypot(cx - nx, cy - ny) >= r;
    });
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
    for (const ref of [this.rotatingDial(), this.twaIndicator(), this.wptIndicator(), this.setIndicator(), this.tackIndicator(),
      this.portLayline(), this.stbdLayline(), this.portSector(), this.speedLine()]) {
      stopTween(ref.nativeElement, TWEEN);
    }
  }
}
