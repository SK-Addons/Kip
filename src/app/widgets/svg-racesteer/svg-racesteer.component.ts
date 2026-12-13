import { Component, ElementRef, input, viewChild, signal, effect, computed, untracked, OnDestroy, inject } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { interpolateRgb } from 'd3-interpolate';
import { textWidthEm } from '../../core/utils/widget-text.util';
import { angleTurn, interpolateAngle, interpolateValue, normalizeAngle, stopTween, tweenValue } from '../../core/utils/widget-tween.util';
import { ringArc } from '../shared/dial-geometry';

interface ISVGRotationObject {
  oldValue: number,
  newValue: number,
}

/** Wind sector edges and middle, in degrees. */
interface ISectorAngles { min: number; mid: number; max: number; }

/** Tween name: one tween per animated element. */
const TWEEN = 'racesteer';

/** Drawing: dial centre, bezel radius and viewBox size (see the template). */
const CENTER_X = 600;
const CENTER_Y = 620;
const BEZEL_RADIUS = 548;
const VIEWBOX_SIZE = 1126;
/** Polar speed line: from the centre (ratio 0) up to this y (ratio 1). */
const SPEED_LINE_TOP = 166;

/** Corner readout height in value font sizes: label 0.42, then the value line, with a 0.07 gap. */
const CORNER_HEIGHT_EM = 0.42 + 1 + 0.07;
/** Sub line under the value (WPT VMG heading): font size, and the extra height it adds. */
const CORNER_SUB_SIZE_EM = 0.32;
const CORNER_SUB_EM = CORNER_SUB_SIZE_EM + 0.07;

/** Heading text box (line-height 1, Roboto): baseline and top of the digits, in ems from the box top. */
const HEADING_BASELINE_EM = 0.84;
const HEADING_DIGIT_TOP_EM = 0.13;
/** Heading size: this many times the corner values, within these shares of the tile's shorter side. */
const HEADING_TO_CORNER = 1.2;
const HEADING_MIN_SHARE = 0.09;
const HEADING_MAX_SHARE = 0.2;

/**
 * Tile layout in px: readout padding, heading size, the band above the dial kept for the heading,
 * the top of the dial, and the top of the heading box (just above the dial).
 */
interface ILayout { width: number; height: number; pad: number; headingSize: number; band: number; dialTop: number; headingTop: number; }

@Component({
  selector: 'svg-racesteer',
  templateUrl: './svg-racesteer.component.svg',
  styleUrl: './svg-racesteer.component.scss',
  imports: [DecimalPipe],
  host: { '[style.--heading-band.px]': 'layout().band' },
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
  /** Tile size in px, from a ResizeObserver. */
  private readonly tileSize = signal({ width: 0, height: 0 });
  private resizeObserver: ResizeObserver | null = null;

  protected readonly compassHeading = input.required<number>();
  protected readonly tackTrue = input.required<number>();
  protected readonly polarSpeedRatio = input.required<number>();
  /** Top-right boat speed readout; null shows '--'. */
  protected readonly boatSpeed = input<number | null>(null);
  protected readonly boatSpeedUnit = input<string>('');
  protected readonly trueWindAngle = input.required<number>();
  protected readonly trueWindSpeed = input<number | null>(null);
  /** Short unit symbols, e.g. 'kn'. */
  protected readonly trueWindSpeedUnit = input<string>('');
  protected readonly vmgUnit = input<string>('');
  protected readonly vmgToWaypointUnit = input<string>('');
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
  protected readonly targetAngle = input.required<number>();
  protected readonly optimalWindAngle = input.required<number>();
  protected readonly targetVMG = input.required<number>();
  protected readonly VMG = input.required<number>();
  protected readonly sailSetupEnabled = input.required<boolean>();
  protected readonly driftEnabled = input.required<boolean>();
  protected readonly driftSet = input<number | undefined>();
  protected readonly driftFlow = input<number | undefined>();
  protected readonly waypointEnabled = input.required<boolean>();
  /** Waypoint bearing relative to the bow (marker), and true (readout); null without a waypoint. */
  protected readonly waypointAngle = input<number | null>(null);
  protected readonly waypointBearing = input<number | null>(null);
  protected readonly vmgToWaypoint = input<number | null>(null);
  protected readonly trueWindMinHistoric = input<number | undefined>();
  protected readonly trueWindMidHistoric = input<number | undefined>();
  protected readonly trueWindMaxHistoric = input<number | undefined>();
  protected readonly gradianColor = input.required<{ start: string; stop: string }>();

  protected compass: ISVGRotationObject = { oldValue: 0, newValue: 0 };
  protected twa: ISVGRotationObject = { oldValue: 0, newValue: 0 };
  protected wpt: ISVGRotationObject = { oldValue: 0, newValue: 0 };
  protected tack: ISVGRotationObject = { oldValue: 0, newValue: 0 };
  protected set: ISVGRotationObject = { oldValue: 0, newValue: 0 };
  private compassInitialized = false;
  private twaInitialized = false;
  private wptInitialized = false;
  private tackInitialized = false;
  private setInitialized = false;

  protected headingValue = signal<string>("--");

  protected nextTargetDirection = computed(() => {
    const hdg = this.compassHeading();
    const targetDirection = this.tackTrue();
    if (hdg == null || targetDirection == null) return 0;
    return Math.abs(angleTurn(targetDirection, hdg));
  });
  protected windAnglePerformanceRatioColor = computed(() => {
    const optimal = this.optimalWindAngle();
    const target = this.targetAngle();
    if (optimal == null || target == null) return this.gradianColor().start;
    return this.ratioColor(1 - Math.abs(optimal - target) / 180);
  });
  protected targetVMGOffset = computed(() => {
    const VMG = this.VMG();
    const targetVMG = this.targetVMG();
    if (VMG == null || targetVMG == null) return "--";
    return (VMG - targetVMG).toFixed(1);
  });
  protected targetVMGOffsetRatioColor = computed(() => {
    const vmg = this.VMG();
    const target = this.targetVMG();
    // No usable target (missing or zero): plain contrast colour rather than an undefined blend.
    if (vmg == null || target == null || !(target > 0)) return 'var(--kip-contrast-color)';
    return this.ratioColor(vmg / target);
  });
  /** Boat speed readout colour: the polar ratio's, as the speed line's. */
  protected readonly polarColor = computed(() => this.ratioColor(this.polarSpeedRatio()));
  protected waypointActive = signal<boolean>(false);

  // Laylines, wind sectors and the speed line: written to the DOM by the tweens (widget-tween),
  // not bound in the template.
  private portLaylinePrev = 0;
  private stbdLaylinePrev = 0;
  private laylinesInitialized = false;
  private sectorPrev: ISectorAngles = { min: 0, mid: 0, max: 0 };
  private windSectorsInitialized = false;
  protected readonly sectorsVisible = signal(false);
  private speedRatioShown = 0;
  private speedLineInitialized = false;

  private readonly RADIUS = 540;
  private readonly ANIMATION_DURATION = 1000;

  /**
   * Heading and corner sizes. The heading is HEADING_TO_CORNER times the corner values, as large as
   * that allows: a larger heading takes a taller band above the dial (smaller dial) and leaves the
   * top corners less room beside it, so the largest heading that still keeps the ratio is searched.
   */
  private readonly sizing = computed<{ layout: ILayout; corner: number }>(() => {
    const { width, height } = this.tileSize();
    const min = Math.min(width, height);
    const sizeFor = (headingSize: number) => {
      const layout = this.layoutFor(width, height, headingSize);
      return { layout, corner: this.cornerSizeFor(layout) };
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
   * Tile layout for a heading size: padding (2.6% of the shorter side, as Wind Steer), and the band
   * above the dial that keeps room for the heading, so the dial never covers it. The heading sits
   * just above the top of the dial, wherever the dial is.
   */
  private layoutFor(width: number, height: number, size: number): ILayout {
    const pad = Math.round(Math.min(width, height) * 0.026);
    const headingSize = Math.round(size);
    const band = Math.round(pad / 2 + headingSize * 0.9);
    const dialHeight = height - band;
    const scale = Math.min(width, dialHeight) / VIEWBOX_SIZE;
    // Bezel top: the viewBox starts 15 units above it (see the template).
    const dialTop = band + (dialHeight - Math.min(width, dialHeight)) / 2 + 15 * scale;
    const headingTop = Math.max(pad / 2, dialTop - pad / 2 - headingSize * HEADING_BASELINE_EM);
    return { width, height, pad, headingSize, band, dialTop, headingTop };
  }

  /**
   * Corner readout size for a layout: the largest that fits in every shown corner of the tile,
   * without reaching the dial, the heading or the middle of the tile (so readouts never overlap).
   * Widths are measured on the text with every digit as 8, so the size doesn't jump as values change.
   */
  private cornerSizeFor(layout: ILayout): number {
    const value = (v: number | null, decimals: number) => (v ?? 0).toFixed(decimals).replace(/\d/g, '8');
    const width = (label: string, reading: string, unit: string) =>
      Math.max(textWidthEm(label, 'bold') * 0.42,
        textWidthEm(reading, 'bold') + (unit ? 0.12 + textWidthEm(unit) * 0.4 : 0));
    // Tack / Gybe takes the WPT VMG corner's height, so their titles and values line up.
    const bottomHeight = CORNER_HEIGHT_EM + (this.waypointVmgShown() ? CORNER_SUB_EM : 0);
    const sizes: number[] = [];
    if (this.speedEnabled()) {
      sizes.push(this.fitCorner(layout, true, width('Speed', value(this.boatSpeed(), 1), this.boatSpeedUnit()), CORNER_HEIGHT_EM));
    }
    if (this.tackEnabled()) {
      sizes.push(this.fitCorner(layout, false, width('Tack / Gybe', '888°', ''), bottomHeight));
    }
    if (this.twsEnabled()) {
      sizes.push(this.fitCorner(layout, true, width('TWS', value(this.trueWindSpeed(), 1), this.trueWindSpeedUnit()), CORNER_HEIGHT_EM));
    }
    if (this.waypointVmgShown()) {
      sizes.push(this.fitCorner(layout, false, Math.max(width('WPT VMG', value(this.vmgToWaypoint(), 1), this.vmgToWaypointUnit()),
        textWidthEm('BRG 888°T') * CORNER_SUB_SIZE_EM), bottomHeight));
    }
    return sizes.length ? Math.min(...sizes) : 0;
  }

  /** Turns an element about the dial centre, animated (shortest way round) or at once. */
  private rotate(element: Element, from: number, to: number, animate = true): void {
    tweenValue(element, TWEEN, animate ? interpolateAngle(from, to) : () => to,
      animate ? this.ANIMATION_DURATION : 0,
      a => element.setAttribute('transform', `rotate(${a} ${CENTER_X} ${CENTER_Y})`));
  }

  constructor() {
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(entries => {
        const box = entries[0]?.contentRect;
        if (box) this.tileSize.set({ width: box.width, height: box.height });
      });
      this.resizeObserver.observe(this.host.nativeElement);
    }

    effect(() => {
      const waypoint = this.waypointEnabled();

      untracked(() => {
        this.waypointActive.set(waypoint);
      });
    });

    effect(() => {
      const raw = this.compassHeading();
      const heading = Number.isFinite(raw) ? Math.round(raw as number) : null;
      if (heading == null) return;

      untracked(() => {
        const first = !this.compassInitialized;
        this.compassInitialized = true;
        this.compass.oldValue = first ? heading : this.compass.newValue;
        this.compass.newValue = heading;
        this.headingValue.set(heading.toString());
        this.rotate(this.rotatingDial().nativeElement, -this.compass.oldValue, -this.compass.newValue,
          !first && this.compass.oldValue !== this.compass.newValue);
      });
    });

    effect(() => {
      const raw = this.targetAngle();
      // target angle path automatically switches between tack and Gybe angles calculations. No need to use dedicated beat and gybe angle paths
      const targetAngle = Number.isFinite(raw) ? Math.round(raw as number) : null;
      if (targetAngle == null) return;

      untracked(() => {
        const first = !this.tackInitialized;
        this.tackInitialized = true;
        this.tack.oldValue = first ? targetAngle : this.tack.newValue;
        this.tack.newValue = targetAngle;
        this.rotate(this.tackIndicator().nativeElement, this.tack.oldValue, this.tack.newValue,
          !first && this.tack.oldValue !== this.tack.newValue);
        this.updateLaylines();
      });
    });

    effect(() => {
      const wptAngle = this.waypointAngle();

      untracked(() => {
        if (wptAngle == null) {
          this.waypointActive.set(false);
          return;
        }
        this.waypointActive.set(this.waypointEnabled());
        const first = !this.wptInitialized;
        this.wptInitialized = true;
        this.wpt.oldValue = first ? wptAngle : this.wpt.newValue;
        this.wpt.newValue = wptAngle;
        this.rotate(this.wptIndicator().nativeElement, this.wpt.oldValue, this.wpt.newValue,
          !first && this.wpt.oldValue !== this.wpt.newValue);
      });
    });

    effect(() => {
      const raw = this.trueWindAngle();
      const trueWindAngle = Number.isFinite(raw) ? Math.round(raw as number) : null;
      const compassRaw = this.compassHeading();
      const compassHeading = Number.isFinite(compassRaw) ? Math.round(compassRaw as number) : null;
      if (trueWindAngle == null || compassHeading == null) return;

      untracked(() => {
        const nextTwa = normalizeAngle(trueWindAngle - compassHeading);
        const first = !this.twaInitialized;
        this.twaInitialized = true;
        this.twa.oldValue = first ? nextTwa : this.twa.newValue;
        this.twa.newValue = nextTwa;
        this.rotate(this.twaIndicator().nativeElement, this.twa.oldValue, this.twa.newValue,
          !first && this.twa.oldValue !== this.twa.newValue);
        this.updateLaylines();
      });
    });

    // Polar speed line: its length and colour follow the ratio; a theme change recolours it at once.
    effect(() => {
      const ratio = this.clampRatio(this.polarSpeedRatio());
      this.gradianColor();

      untracked(() => {
        const animate = this.speedLineInitialized && ratio !== this.speedRatioShown;
        this.speedLineInitialized = true;
        tweenValue(this.speedLine().nativeElement, TWEEN, interpolateValue(this.speedRatioShown, ratio),
          animate ? this.ANIMATION_DURATION : 0, r => this.drawSpeedLine(r));
      });
    });

    effect(() => {
      const raw = this.driftSet();
      const driftSet = Number.isFinite(raw as number) ? Math.round(raw as number) : null;
      if (driftSet == null) return;

      untracked(() => {
        const first = !this.setInitialized;
        this.setInitialized = true;
        this.set.oldValue = first ? driftSet : this.set.newValue;
        this.set.newValue = driftSet;
        this.rotate(this.setIndicator().nativeElement, this.set.oldValue, this.set.newValue,
          !first && this.set.oldValue !== this.set.newValue);
      });
    });

    // Wind sectors follow the historic wind and the target angle; they sit on the compass card, so
    // heading changes turn them with it.
    effect(() => {
      const enabled = this.windSectorEnabled();
      const min = this.trueWindMinHistoric();
      const mid = this.trueWindMidHistoric();
      const max = this.trueWindMaxHistoric();
      void this.targetAngle();

      untracked(() => {
        if (!enabled || min == null || mid == null || max == null) {
          stopTween(this.portSector().nativeElement, TWEEN);
          stopTween(this.stbdSector().nativeElement, TWEEN);
          this.sectorsVisible.set(false);
          // Shown again later: draw at the new wind at once, not sweeping from the old one.
          this.windSectorsInitialized = false;
          return;
        }
        const next: ISectorAngles = { min, mid, max };
        const first = !this.windSectorsInitialized;
        this.windSectorsInitialized = true;
        this.sectorsVisible.set(true);
        this.animateWindSector(first ? next : this.sectorPrev, next, true, !first);
        this.animateWindSector(first ? next : this.sectorPrev, next, false, !first);
        this.sectorPrev = next;
      });
    });
  }

  /** Laylines: either side of the true wind, half the target angle away. */
  private updateLaylines(): void {
    if (!this.twaInitialized) return;

    const raw = this.targetAngle();
    const targetAngle = Number.isFinite(raw) ? Math.round(raw as number) / 2 : null;
    if (targetAngle == null) return;
    const base = Number(this.twa.newValue);
    const port = normalizeAngle(base - targetAngle);
    const stbd = normalizeAngle(base + targetAngle);
    const animate = this.laylinesInitialized;
    this.laylinesInitialized = true;

    this.animateLayline(this.portLayline().nativeElement, this.portLaylinePrev, port, animate);
    this.portLaylinePrev = port;
    this.animateLayline(this.stbdLayline().nativeElement, this.stbdLaylinePrev, stbd, animate);
    this.stbdLaylinePrev = stbd;
  }

  /** Animates a layline from one angle to another (shortest way round), or draws it at once. */
  private animateLayline(el: SVGPathElement, from: number, to: number, animate: boolean): void {
    tweenValue(el, TWEEN, animate ? interpolateAngle(from, to) : () => to, animate ? this.ANIMATION_DURATION : 0,
      a => el.setAttribute('d', this.laylinePath(a)));
  }

  /** Straight line from the dial centre out to the layline radius, at an angle. */
  private laylinePath(angleDeg: number): string {
    const radian = (angleDeg * Math.PI) / 180;
    const x = Math.floor(this.RADIUS * Math.sin(radian) + CENTER_X);
    const y = Math.floor((this.RADIUS * Math.cos(radian) * -1) + CENTER_Y);
    return `M ${CENTER_X},${CENTER_Y} L ${x},${y}`;
  }

  /** Animates a wind sector between two sets of angles, or draws it at once. */
  private animateWindSector(from: ISectorAngles, to: ISectorAngles, isPort: boolean, animate: boolean): void {
    const el = (isPort ? this.portSector() : this.stbdSector()).nativeElement;
    // Each angle moves the short way round (359 -> 1 turns +2, not -358), so a sector crossing
    // north never sweeps the whole dial while it animates.
    const lerp = (t: number): ISectorAngles => ({
      min: from.min + angleTurn(from.min, to.min) * t,
      mid: from.mid + angleTurn(from.mid, to.mid) * t,
      max: from.max + angleTurn(from.max, to.max) * t,
    });
    tweenValue(el, TWEEN, animate ? (t => t) : () => 1, animate ? this.ANIMATION_DURATION : 0,
      t => el.setAttribute('d', this.sectorPath(lerp(t), isPort)));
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
    const { start, stop } = this.gradianColor();
    return interpolateRgb(start, stop)(this.clampRatio(ratio));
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
  private fitCorner(layout: ILayout, top: boolean, widthEm: number, heightEm: number): number {
    const { width, height, pad, headingSize, band, headingTop } = layout;
    if (!width || !height) return 0;
    const dialHeight = height - band;
    const cx = width / 2;
    // Dial centre measured from the corner's own edge (top or bottom).
    const cy = top ? band + dialHeight / 2 : dialHeight / 2;
    const r = Math.min(width, dialHeight) * BEZEL_RADIUS / VIEWBOX_SIZE + pad;
    // Heading half width: digits centred, then the degree sign and T on one side.
    const headingHalf = (textWidthEm('888', 'bold') / 2 + textWidthEm('°T', 'bold')) * headingSize;
    const fits = (size: number): boolean => {
      const x2 = pad + widthEm * size, y2 = pad + heightEm * size;
      if (x2 > cx - pad / 2 || y2 > height / 2 - pad / 2) return false;
      if (top && y2 > headingTop + headingSize * HEADING_DIGIT_TOP_EM - pad && x2 > cx - headingHalf - pad) return false;
      // Nearest point of the box to the dial centre must be outside the dial.
      const nx = Math.min(Math.max(cx, pad), x2), ny = Math.min(Math.max(cy, pad), y2);
      return Math.hypot(cx - nx, cy - ny) >= r;
    };
    let lo = 0, hi = height;
    for (let i = 0; i < 20; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) lo = mid; else hi = mid;
    }
    return Math.floor(lo);
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
    for (const ref of [this.rotatingDial(), this.twaIndicator(), this.wptIndicator(), this.setIndicator(), this.tackIndicator(),
      this.portLayline(), this.stbdLayline(), this.portSector(), this.stbdSector(), this.speedLine()]) {
      if (ref?.nativeElement) stopTween(ref.nativeElement, TWEEN);
    }
  }
}
