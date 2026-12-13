import { Component, ElementRef, input, viewChild, signal, effect, untracked, OnDestroy, afterRenderEffect, computed, inject } from '@angular/core';
import { SvgValueLayout } from '../../core/utils/widget-text.util';
import { angleTurn, interpolateAngle, normalizeAngle, stopTween, tweenTo, tweenValue } from '../../core/utils/widget-tween.util';
import { ringArc, rotate } from '../shared/dial-geometry';
import { CORNER_HEIGHT_EM, cornerWidthEm, digitMask, largestFit } from '../shared/corner-readout';
import { DecimalPipe } from '@angular/common';

/** Wind sector edges and middle, in degrees. */
interface ISectorAngles { min: number; mid: number; max: number; }

/** Elements turned about the dial centre. */
type TurningElement = 'dial' | 'cog' | 'wpt' | 'awa' | 'twa' | 'set';

/** Tween name, the same for every animated element. */
const TWEEN = 'windsteer';

/** Dial radius as a share of the tile's shorter side (bezel r 499 in the 1028 viewBox). */
const DIAL_RADIUS_SHARE = 499 / 1028;
/** Corner readout font sizes (px) by corner. */
interface ICornerSizes { aws: number; tws: number; depth: number; speed: number; }

@Component({
  selector: 'svg-windsteer',
  templateUrl: './svg-windsteer.component.svg',
  styleUrl: './svg-windsteer.component.scss',
  imports: [DecimalPipe],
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
  /** Tile size in px, from a ResizeObserver. */
  private readonly tileSize = signal({ width: 0, height: 0 });
  private resizeObserver: ResizeObserver | null = null;

  protected readonly compassHeading = input.required<number>();
  protected readonly compassModeEnabled = input.required<boolean>();
  /** Heading has data; when false the heading readout is hidden. */
  protected readonly headingEnabled = input<boolean>(true);
  /** Apparent wind angle has data; when false its indicator and laylines are hidden. */
  protected readonly awaEnabled = input<boolean>(true);
  protected readonly courseOverGroundAngle = input<number | undefined>(undefined);
  protected readonly courseOverGroundEnabled = input.required<boolean>();
  protected readonly trueWindAngle = input.required<number>();
  protected readonly twsEnabled = input.required<boolean>();
  protected readonly twaEnabled = input.required<boolean>();
  protected readonly trueWindSpeed = input.required<number>();
  protected readonly trueWindSpeedUnit = input.required<string>();
  protected readonly appWindAngle = input.required<number>();
  protected readonly awsEnabled = input.required<boolean>();
  protected readonly appWindSpeed = input.required<number>();
  protected readonly appWindSpeedUnit = input.required<string>();
  /** Bottom-left depth readout; shown when enabled (path set and data arriving). */
  protected readonly depth = input<number>(0);
  protected readonly depthUnit = input<string>('');
  protected readonly depthEnabled = input<boolean>(false);
  /** Bottom-right boat speed readout (STW or SOG). */
  protected readonly speed = input<number>(0);
  protected readonly speedUnit = input<string>('');
  protected readonly speedLabel = input<string>('STW');
  protected readonly speedEnabled = input<boolean>(false);
  protected readonly laylineAngle = input<number | undefined>(undefined);
  protected readonly closeHauledLineEnabled = input.required<boolean>();
  protected readonly windSectorEnabled = input.required<boolean>();
  protected readonly driftEnabled = input.required<boolean>();
  protected readonly driftSet = input<number | undefined>(undefined);
  protected readonly driftFlow = input<number | undefined>(undefined);
  /** Short unit symbol shown after the drift speed, e.g. 'kn'. */
  protected readonly driftUnit = input<string>('');
  protected readonly waypointAngle = input<number | undefined>(undefined);
  protected readonly waypointEnabled = input.required<boolean>();
  protected readonly trueWindMinHistoric = input<number | undefined>(undefined);
  protected readonly trueWindMidHistoric = input<number | undefined>(undefined);
  protected readonly trueWindMaxHistoric = input<number | undefined>(undefined);

  /** Gap between the corner readouts and the tile edge, the dial and each other. */
  protected readonly cornerPad = computed(() => Math.round(Math.min(this.tileSize().width, this.tileSize().height) * 0.026));

  // Corner values with every digit as 8: the sizing below reads these, so it only reruns when a
  // value's digit pattern changes, not on every value.
  private readonly awsMask = computed(() => digitMask(this.appWindSpeed(), 1));
  private readonly twsMask = computed(() => digitMask(this.trueWindSpeed(), 1));
  private readonly depthMask = computed(() => digitMask(this.depth(), 1));
  private readonly speedMask = computed(() => digitMask(this.speed(), 1));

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
      aws: fit('AWS', this.awsMask(), this.appWindSpeedUnit()),
      tws: fit('TWS', this.twsMask(), this.trueWindSpeedUnit()),
      depth: fit('Depth', this.depthMask(), this.depthUnit()),
      speed: fit(this.speedLabel(), this.speedMask(), this.speedUnit()),
    };
  });

  protected readonly headingValue = signal<string>('--');
  protected readonly waypointActive = computed(() => this.waypointEnabled() && Number.isFinite(this.waypointAngle()));
  protected readonly sectorsVisible = signal(false);

  /** Angle each element is drawn at now; null until drawn, so the next value is drawn at once. */
  private readonly shown: Record<TurningElement, number | null> = { dial: null, cog: null, wpt: null, awa: null, twa: null, set: null };
  /** Latest dial heading (0 when compass mode is off) and apparent wind angle: laylines and sectors are drawn from them. */
  private dialHeading = 0;
  private awaAngle = 0;
  /** Compass mode at the last heading, to redraw laylines and sectors when it changes. */
  private lastModeEnabled: boolean | null = null;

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

  constructor() {
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(entries => {
        const box = entries[0]?.contentRect;
        if (box) this.tileSize.set({ width: box.width, height: box.height });
      });
      this.resizeObserver.observe(this.host.nativeElement);
    }

    // Heading: the digits stay centred; the degree sign goes right after them, as on the compass dial.
    afterRenderEffect(() => {
      this.headingLayout.place(this.headingText().nativeElement, this.headingDegree().nativeElement, this.headingValue(), '°', 132);
    });

    effect(() => {
      const modeEnabled = this.compassModeEnabled();
      const rawHeading = this.compassHeading();
      if (!Number.isFinite(rawHeading)) return;
      const heading = Math.round(rawHeading);

      untracked(() => {
        this.dialHeading = modeEnabled ? heading : 0;
        this.headingValue.set(heading.toString());
        this.turn('dial', this.rotatingDial().nativeElement, -this.dialHeading);
        // Laylines and sectors are drawn in dial-local angles that include the heading in compass
        // mode: redraw them at once when it moves, or when the mode changes.
        if (modeEnabled || modeEnabled !== this.lastModeEnabled) {
          this.updateCloseHauledLines(false);
          this.updateWindSectors(false);
        }
        this.lastModeEnabled = modeEnabled;
      });
    });

    effect(() => {
      const raw = this.courseOverGroundAngle();
      const modeEnabled = this.compassModeEnabled();
      if (raw == null || !Number.isFinite(raw)) return;
      const cogAngle = Math.round(raw);

      untracked(() => this.turn('cog', this.cogIndicator().nativeElement, cogAngle - (modeEnabled ? this.dialHeading : 0)));
    });

    effect(() => {
      const bearing = this.waypointAngle();
      // Tracked too, so the marker appears as soon as waypoint data starts (not on the next bearing change).
      const active = this.waypointActive();
      // The marker sits in the fixed indicator layer (above the wind markers), so like COG it is
      // drawn relative to the heading, and follows heading changes as well as bearing changes.
      const heading = this.compassModeEnabled() ? this.compassHeading() : 0;

      untracked(() => {
        const el = this.wptIndicator().nativeElement;
        if (!active || bearing == null) {
          // Hidden: shown again later, it is drawn at once at the new bearing.
          stopTween(el, TWEEN);
          this.shown.wpt = null;
          return;
        }
        this.turn('wpt', el, Math.round(bearing - (Number.isFinite(heading) ? heading : 0)));
      });
    });

    effect(() => {
      const raw = this.appWindAngle();
      if (!Number.isFinite(raw)) return;
      const appWindAngle = Math.round(raw);

      untracked(() => {
        const first = this.shown.awa == null;
        this.awaAngle = appWindAngle;
        this.turn('awa', this.awaIndicator().nativeElement, appWindAngle);
        // Laylines align to apparent wind; recompute on AWA
        this.updateCloseHauledLines(!first);
      });
    });

    effect(() => {
      const raw = this.trueWindAngle();
      const modeEnabled = this.compassModeEnabled();
      if (!Number.isFinite(raw)) return;
      const trueWindAngle = Math.round(raw);

      untracked(() => this.turn('twa', this.twaIndicator().nativeElement, trueWindAngle - (modeEnabled ? this.dialHeading : 0)));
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
      const raw = this.driftSet();
      if (raw == null || !Number.isFinite(raw)) return;
      const driftSet = Math.round(raw);

      untracked(() => this.turn('set', this.setIndicator().nativeElement, driftSet));
    });

    // Ensure wind sectors update on min/mid/max or layline changes, and clear when disabled
    effect(() => {
      const enabled = this.windSectorEnabled();
      void this.trueWindMinHistoric();
      void this.trueWindMidHistoric();
      void this.trueWindMaxHistoric();
      void this.laylineAngle();

      untracked(() => {
        if (!enabled) {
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

    // Dial-local angle must include heading so that dial rotation (-heading) yields boat-relative result
    const modeEnabled = this.compassModeEnabled();
    const heading = modeEnabled ? this.dialHeading : 0;
    const boatBase = modeEnabled ? this.awaAngle : 0;
    const lay = Number(this.laylineAngle()) || 0;
    this.animateLayline('port', normalizeAngle(heading + boatBase - lay), animate);
    this.animateLayline('stbd', normalizeAngle(heading + boatBase + lay), animate);
  }

  /** Animates a layline to a dial angle (shortest way round), or draws it at once. */
  private animateLayline(side: 'port' | 'stbd', to: number, withAnim: boolean): void {
    const el = (side === 'port' ? this.portLayline() : this.stbdLayline()).nativeElement;
    const from = this.laylineShown[side];
    const animate = withAnim && from != null && this.angleGap(from, to) >= this.EPS_ANGLE;
    tweenTo(el, TWEEN, from, to, animate ? this.ANIMATION_DURATION : 0, interpolateAngle, a => {
      this.laylineShown[side] = a;
      el.setAttribute('d', this.laylinePath(a));
    });
  }

  /** Straight line from the dial centre out to the layline radius, at a dial angle. */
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

    const to: ISectorAngles = { min, mid, max };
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
    const r = Math.min(width, height) * DIAL_RADIUS_SHARE + pad;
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
    const modeEnabled = this.compassModeEnabled();
    const heading = modeEnabled ? this.dialHeading : 0;
    // Dial-local = heading + boat-relative (AWA min/mid/max + lay offset)
    // When compass mode is off, position sectors relative to laylines (remove AWA base)
    const toDial = (a: number) => modeEnabled
      ? normalizeAngle(heading + a + offset)
      : normalizeAngle(offset + a - this.awaAngle);
    const mid = toDial(state.mid);
    const signed = (a: number) => angleTurn(mid, toDial(a));
    return ringArc(0, this.RADIUS, mid + signed(state.min), mid + signed(state.max));
  }
}
