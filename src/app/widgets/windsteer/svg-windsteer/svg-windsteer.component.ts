import { afterNextRender, ChangeDetectorRef, Component, ElementRef, input, viewChild, signal, effect, untracked, OnDestroy, afterRenderEffect, computed, inject } from '@angular/core';
import { SvgValueLayout, widgetCardPadding } from '../../../core/utils/widget-text.util';
import { angleTurn, interpolateAngle, normalizeAngle } from '../../../core/utils/angle.util';
import { stopTween, tweenTo, tweenValue } from '../../../core/utils/widget-tween.util';
import { ringArc, rotate } from '../../../widget-kit/gauges/dial-geometry';
import { CORNER_HEIGHT_EM, cornerWidthEm, digitMask, largestFit } from '../../../widget-kit/gauges/corner-readout';
import { NO_READING, readingText, type Reading } from '../../../core/widget/widget-reading';
import { StaleReadingDirective } from '../../../widget-kit/stale/stale-reading.directive';

/** Wind sector edges and middle, in degrees. */
interface ISectorAngles { min: number; mid: number; max: number; }

/** Elements turned about the dial centre. */
type TurningElement = 'dial' | 'cog' | 'wpt' | 'awa' | 'twa' | 'set';

/** Tween name, the same for every animated element. */
const TWEEN = 'windsteer';

/** Corner readout font sizes (px) by corner. */
interface ICornerSizes { aws: number; tws: number; depth: number; speed: number; }

@Component({
  selector: 'svg-windsteer',
  templateUrl: './svg-windsteer.component.svg',
  styleUrl: './svg-windsteer.component.scss',
  imports: [StaleReadingDirective],
})
export class SvgWindsteerComponent implements OnDestroy {
  protected readonly rotatingDial = viewChild.required<ElementRef<SVGGElement>>('rotatingDial');
  protected readonly awaIndicator = viewChild.required<ElementRef<SVGGElement>>('awaIndicator');
  protected readonly twaIndicator = viewChild.required<ElementRef<SVGGElement>>('twaIndicator');
  protected readonly wptIndicator = viewChild.required<ElementRef<SVGGElement>>('wptIndicator');
  protected readonly setIndicator = viewChild.required<ElementRef<SVGGElement>>('setIndicator');
  protected readonly cogIndicator = viewChild.required<ElementRef<SVGGElement>>('cogIndicator');
  private readonly headingText = viewChild.required<ElementRef<SVGTextElement>>('headingText');
  private readonly headingDegree = viewChild.required<ElementRef<SVGTextElement>>('headingDegree');
  private readonly portLayline = viewChild.required<ElementRef<SVGPathElement>>('portLayline');
  private readonly stbdLayline = viewChild.required<ElementRef<SVGPathElement>>('stbdLayline');
  private readonly portSector = viewChild.required<ElementRef<SVGPathElement>>('portSector');
  private readonly stbdSector = viewChild.required<ElementRef<SVGPathElement>>('stbdSector');

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly changeDetector = inject(ChangeDetectorRef);
  /** Tile size in px, from a ResizeObserver. */
  private readonly tileSize = signal({ width: 0, height: 0 });
  private resizeObserver: ResizeObserver | null = null;

  /** Null without live data: the heading readout, the compass labels and the markers set to a compass direction are then hidden. */
  protected readonly compassHeading = input.required<number | null>();
  protected readonly compassModeEnabled = input.required<boolean>();
  protected readonly courseOverGroundAngle = input<number | null>(null);
  protected readonly courseOverGroundEnabled = input.required<boolean>();
  /** True wind, as an angle to the bow; null without live data. */
  protected readonly trueWindAngle = input.required<number | null>();
  protected readonly twaEnabled = input.required<boolean>();
  /** Null without live data: its indicator and the laylines are then hidden. */
  protected readonly appWindAngle = input.required<number | null>();
  // Corner readouts: each shows when enabled and once its path sent a value.
  protected readonly appWindSpeed = input.required<Reading<number>>();
  protected readonly awsEnabled = input.required<boolean>();
  protected readonly trueWindSpeed = input.required<Reading<number>>();
  protected readonly twsEnabled = input.required<boolean>();
  protected readonly depth = input<Reading<number>>(NO_READING);
  protected readonly depthEnabled = input<boolean>(false);
  /** Boat speed (STW or SOG). */
  protected readonly speed = input<Reading<number>>(NO_READING);
  protected readonly speedLabel = input<string>('STW');
  protected readonly speedEnabled = input<boolean>(false);
  protected readonly laylineAngle = input<number | undefined>(undefined);
  protected readonly closeHauledLineEnabled = input.required<boolean>();
  protected readonly windSectorEnabled = input.required<boolean>();
  protected readonly driftEnabled = input.required<boolean>();
  /** Compass direction the current sets to, and its speed; null without live data. */
  protected readonly driftSet = input<number | null>(null);
  protected readonly driftFlow = input<number | null>(null);
  /** Short unit symbol shown after the drift speed, e.g. 'kn'. */
  protected readonly driftUnit = input<string>('');
  protected readonly waypointAngle = input<number | null>(null);
  protected readonly waypointEnabled = input.required<boolean>();
  protected readonly trueWindMinHistoric = input<number | undefined>(undefined);
  protected readonly trueWindMidHistoric = input<number | undefined>(undefined);
  protected readonly trueWindMaxHistoric = input<number | undefined>(undefined);

  /** Gap between the corner readouts and the tile edge, the dial and each other: the standard tile padding. */
  protected readonly cornerPad = signal(widgetCardPadding());

  // Corner values with every digit as 8: the sizing below reads these, so it only reruns when a
  // value's digit pattern changes, not on every value.
  private readonly awsMask = computed(() => digitMask(this.appWindSpeed().value, 1));
  private readonly twsMask = computed(() => digitMask(this.trueWindSpeed().value, 1));
  private readonly depthMask = computed(() => digitMask(this.depth().value, 1));
  private readonly speedMask = computed(() => digitMask(this.speed().value, 1));

  /**
   * Corner readout sizes: each as large as fits in its corner of the tile, without reaching the
   * dial (which keeps its size) or the middle of the tile (so readouts never overlap). Widths are
   * measured on the text with every digit as 8, so sizes don't jump as values change.
   */
  protected readonly cornerSizes = computed<ICornerSizes>(() => {
    const { width, height } = this.tileSize();
    const pad = this.cornerPad();
    const fit = (label: string, mask: string, unit: string) => this.fitCorner(width, height, pad, cornerWidthEm(label, mask, unit));
    return {
      aws: fit('AWS', this.awsMask(), this.appWindSpeed().unit),
      tws: fit('TWS', this.twsMask(), this.trueWindSpeed().unit),
      depth: fit('DPT', this.depthMask(), this.depth().unit),
      speed: fit(this.speedLabel(), this.speedMask(), this.speed().unit),
    };
  });

  protected readonly headingValue = computed(() => {
    const heading = this.compassHeading();
    return heading === null ? '--' : normalizeAngle(Math.round(heading)).toString();
  });
  protected readonly sectorsVisible = signal(false);
  /** Without heading data, the dial labels and the markers set to a compass direction (course, waypoint, current) have no right place. */
  protected readonly compassMarkersVisible = computed(() => this.compassModeEnabled() && this.compassHeading() !== null);
  protected readonly courseVisible = computed(() => this.courseOverGroundEnabled() && this.compassMarkersVisible() && this.courseOverGroundAngle() !== null);
  protected readonly waypointVisible = computed(() => this.waypointEnabled() && this.compassMarkersVisible() && this.waypointAngle() !== null);
  /** The current shows whole: its speed without its direction, or the reverse, says too little. */
  protected readonly driftVisible = computed(() => this.driftEnabled() && this.compassModeEnabled() && this.driftSet() !== null && this.driftFlow() !== null);
  protected readonly driftArrowVisible = computed(() => this.driftVisible() && this.compassMarkersVisible());
  protected readonly trueWindVisible = computed(() => this.twaEnabled() && this.trueWindAngle() !== null);
  protected readonly text = readingText;

  /** Angle each element is drawn at now; null while it is not shown, so it is then drawn at once, not swept in. */
  private readonly shown: Record<TurningElement, number | null> = { dial: null, cog: null, wpt: null, awa: null, twa: null, set: null };
  /**
   * Heading the dial is turned to: 0 when compass mode is off, or without heading data. Only the dial turns: a
   * marker set to a compass direction (course, waypoint, current) is drawn at its angle to this heading, so it
   * follows it too.
   */
  private readonly dialHeading = computed(() => {
    const heading = this.compassHeading();
    return this.compassMarkersVisible() && heading !== null ? Math.round(heading) : 0;
  });
  /** Latest apparent wind angle: laylines and sectors are drawn from it. */
  private awaAngle = 0;

  // Laylines (close-hauled lines) and wind sectors: their paths are written to the DOM by the
  // tweens (widget-tween), not bound in the template. Null when not drawn.
  private readonly laylineShown: { port: number | null; stbd: number | null } = { port: null, stbd: null };
  private sectorShown: ISectorAngles | null = null;

  private readonly CENTER = 500;
  private readonly RADIUS = 350;
  private readonly ANIMATION_DURATION = 900;
  private readonly EPS_ANGLE = 1.0; // degrees, gate tiny animations
  /** Heading digits centred on the dial, the degree sign after them; measured only when the digit pattern changes. */
  private readonly headingLayout = new SvgValueLayout({ centerX: this.CENTER, maxWidth: 2 * this.CENTER, minSize: 132, gap: 8 });

  /** Turns an element about the dial centre to `angle`, animated from where it is drawn (shortest way round). */
  private turn(key: TurningElement, element: Element, angle: number): void {
    tweenTo(element, TWEEN, this.shown[key], normalizeAngle(angle), this.ANIMATION_DURATION, interpolateAngle, a => {
      this.shown[key] = a;
      rotate(element, a, this.CENTER, this.CENTER);
    });
  }

  /** Turns a marker to its angle while it is shown. Hidden or without an angle (NaN), it is stopped: the next angle is drawn at once. */
  private placeMarker(key: TurningElement, marker: ElementRef<SVGGElement>, isShown: boolean, angle: number): void {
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

    // Heading: the digits stay centred; the degree sign goes right after them, as on the compass dial. Their
    // width can only be measured while they are shown.
    afterRenderEffect(() => {
      if (this.compassHeading() === null) return;
      this.headingLayout.place(this.headingText().nativeElement, this.headingDegree().nativeElement, this.headingValue(), '°', 132);
    });

    effect(() => {
      const dialHeading = this.dialHeading();
      // Fixed with compass mode off or without heading data. The first heading after that is drawn at once, as
      // the markers are: they always turn together.
      const isTurning = this.compassMarkersVisible();
      untracked(() => {
        const dial = this.rotatingDial().nativeElement;
        if (isTurning) {
          this.turn('dial', dial, -dialHeading);
          return;
        }
        stopTween(dial, TWEEN);
        rotate(dial, 0, this.CENTER, this.CENTER);
        this.shown.dial = null;
      });
    });

    effect(() => {
      const isShown = this.courseVisible();
      const course = this.courseOverGroundAngle();
      const dialHeading = this.dialHeading();

      untracked(() => this.placeMarker('cog', this.cogIndicator(), isShown, (course ?? NaN) - dialHeading));
    });

    effect(() => {
      const isShown = this.waypointVisible();
      const bearing = this.waypointAngle();
      const dialHeading = this.dialHeading();

      untracked(() => this.placeMarker('wpt', this.wptIndicator(), isShown, (bearing ?? NaN) - dialHeading));
    });

    effect(() => {
      const appWindAngle = this.appWindAngle();

      untracked(() => {
        const first = this.shown.awa == null;
        this.placeMarker('awa', this.awaIndicator(), true, appWindAngle ?? NaN);
        if (appWindAngle === null) return;
        this.awaAngle = Math.round(appWindAngle);
        // Laylines align to apparent wind; recompute on AWA
        this.updateCloseHauledLines(!first);
        // With compass mode off, the sectors are drawn from it too.
        if (!this.compassModeEnabled()) this.updateWindSectors(!first);
      });
    });

    effect(() => {
      const isShown = this.trueWindVisible();
      const trueWindAngle = this.trueWindAngle();

      untracked(() => this.placeMarker('twa', this.twaIndicator(), isShown, trueWindAngle ?? NaN));
    });

    // Compass mode changes what laylines and sectors are drawn from: both at once, to stay together.
    effect(() => {
      void this.compassModeEnabled();
      untracked(() => {
        this.updateCloseHauledLines(false);
        this.updateWindSectors(false);
      });
    });

    // Laylines follow the layline angle; hidden, they are drawn at once when shown again.
    effect(() => {
      void this.laylineAngle();
      const enabled = this.closeHauledLineEnabled();
      untracked(() => {
        if (enabled) {
          this.updateCloseHauledLines();
          return;
        }
        stopTween(this.portLayline().nativeElement, TWEEN);
        stopTween(this.stbdLayline().nativeElement, TWEEN);
        this.laylineShown.port = null;
        this.laylineShown.stbd = null;
      });
    });

    effect(() => {
      const isShown = this.driftArrowVisible();
      const driftSet = this.driftSet();
      const dialHeading = this.dialHeading();

      untracked(() => this.placeMarker('set', this.setIndicator(), isShown, (driftSet ?? NaN) - dialHeading));
    });

    // Ensure wind sectors update on min/mid/max or layline changes, and clear when disabled or without wind history
    effect(() => {
      const enabled = this.windSectorEnabled();
      const history = [this.trueWindMinHistoric(), this.trueWindMidHistoric(), this.trueWindMaxHistoric()];
      void this.laylineAngle();

      untracked(() => {
        if (!enabled || history.some(angle => angle == null)) {
          // Stop any running sector animation and hide the sectors.
          stopTween(this.portSector().nativeElement, TWEEN);
          this.sectorsVisible.set(false);
          // Shown again later: draw at the new wind at once, not sweeping from the old one.
          this.sectorShown = null;
          return;
        }
        this.updateWindSectors(true);
      });
    });
  }

  private updateCloseHauledLines(animate = true): void {
    if (!this.closeHauledLineEnabled()) return;

    // Angles to the bow: either side of the apparent wind, or of the bow when compass mode is off.
    const middle = this.compassModeEnabled() ? this.awaAngle : 0;
    const lay = Number(this.laylineAngle()) || 0;
    this.animateLayline('port', normalizeAngle(middle - lay), animate);
    this.animateLayline('stbd', normalizeAngle(middle + lay), animate);
  }

  /** Animates a layline to an angle to the bow (shortest way round), or draws it at once. */
  private animateLayline(side: 'port' | 'stbd', to: number, withAnim: boolean): void {
    const el = (side === 'port' ? this.portLayline() : this.stbdLayline()).nativeElement;
    const from = this.laylineShown[side];
    const animate = withAnim && from != null && this.angleGap(from, to) >= this.EPS_ANGLE;
    tweenTo(el, TWEEN, from, to, animate ? this.ANIMATION_DURATION : 0, interpolateAngle, a => {
      this.laylineShown[side] = a;
      el.setAttribute('d', this.laylinePath(a));
    });
  }

  /** Straight line from the dial centre out to the layline radius, at an angle to the bow. */
  private laylinePath(angleDeg: number): string {
    const radian = (angleDeg * Math.PI) / 180;
    const x = Math.floor(this.RADIUS * Math.sin(radian) + this.CENTER);
    const y = Math.floor((this.RADIUS * Math.cos(radian) * -1) + this.CENTER);
    return `M ${this.CENTER},${this.CENTER} L ${x},${y}`;
  }

  /** Draws the wind sectors at the historic wind, animated from where they are drawn or at once. */
  private updateWindSectors(animate = true): void {
    const min = this.trueWindMinHistoric();
    const mid = this.trueWindMidHistoric();
    const max = this.trueWindMaxHistoric();
    if (!this.windSectorEnabled() || min == null || mid == null || max == null) return;

    // Angles to the bow of the apparent wind. With compass mode off, the laylines are either side of the bow,
    // not of the wind, and the sectors stay on them.
    const base = this.compassModeEnabled() ? 0 : -this.awaAngle;
    const to: ISectorAngles = { min: normalizeAngle(min + base), mid: normalizeAngle(mid + base), max: normalizeAngle(max + base) };
    const from = this.sectorShown;
    this.sectorsVisible.set(true);
    const smallMove = from == null || (
      this.angleGap(from.min, to.min) < this.EPS_ANGLE &&
      this.angleGap(from.mid, to.mid) < this.EPS_ANGLE &&
      this.angleGap(from.max, to.max) < this.EPS_ANGLE);
    const run = animate && !smallMove;
    // Each angle moves the short way round (359 -> 1 turns +2, not -358), so a sector crossing
    // north never sweeps the whole dial while it animates.
    const at = (t: number): ISectorAngles => from == null || t >= 1 ? to : {
      min: from.min + angleTurn(from.min, to.min) * t,
      mid: from.mid + angleTurn(from.mid, to.mid) * t,
      max: from.max + angleTurn(from.max, to.max) * t,
    };
    const port = this.portSector().nativeElement;
    const stbd = this.stbdSector().nativeElement;
    // One tween draws both sectors: they share the same angles.
    tweenValue(port, TWEEN, run ? (t => t) : () => 1, run ? this.ANIMATION_DURATION : 0, t => {
      const state = at(t);
      this.sectorShown = state;
      port.setAttribute('d', this.computeSectorPath(state, true));
      stbd.setAttribute('d', this.computeSectorPath(state, false));
    });
  }

  /**
   * Largest font size (px) for a corner readout `widthEm` value-ems wide: its box, set `pad` in from
   * the corner, must stay `pad` clear of the dial circle and of the tile's middle lines. All corners
   * have the same room, so the top-left one is computed.
   */
  private fitCorner(width: number, height: number, pad: number, widthEm: number): number {
    if (!width || !height) return 0;
    const cx = width / 2, cy = height / 2;
    // The dial sits `pad` in from the tile edges too, so its radius plus `pad` is half the tile.
    const r = Math.min(width, height) / 2;
    return largestFit(height, size => {
      const x2 = pad + widthEm * size, y2 = pad + CORNER_HEIGHT_EM * size;
      if (x2 > cx - pad / 2 || y2 > cy - pad / 2) return false;
      // Nearest point of the box to the dial centre must be outside the dial.
      const nx = Math.min(Math.max(cx, pad), x2), ny = Math.min(Math.max(cy, pad), y2);
      return Math.hypot(cx - nx, cy - ny) >= r;
    });
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
    for (const ref of [this.rotatingDial(), this.awaIndicator(), this.twaIndicator(), this.wptIndicator(), this.setIndicator(),
      this.cogIndicator(), this.portLayline(), this.stbdLayline(), this.portSector()]) {
      stopTween(ref.nativeElement, TWEEN);
    }
  }

  /** Size of the shortest turn between two angles, 0-180. */
  private angleGap(from: number, to: number): number {
    return Math.abs(angleTurn(from, to));
  }

  /**
   * Wind sector wedge from the dial centre between its min and max angles, drawn with the shared
   * ringArc (d3-shape) in the group translated to the dial centre. The edges are unwrapped around
   * the middle angle so a sector crossing north is drawn the short way.
   */
  private computeSectorPath(state: ISectorAngles, isPort: boolean): string {
    const lay = Number(this.laylineAngle()) || 0;
    const offset = lay * (isPort ? -1 : 1);
    const mid = normalizeAngle(state.mid + offset);
    return ringArc(0, this.RADIUS, mid + angleTurn(state.mid, state.min), mid + angleTurn(state.mid, state.max));
  }
}
