import { Component, ElementRef, input, viewChild, signal, effect, untracked, OnDestroy, afterRenderEffect, computed, inject } from '@angular/core';
import { textWidthEm } from '../../core/utils/widget-text.util';
import { angleTurn, interpolateAngle, normalizeAngle, stopTween, tweenValue } from '../../core/utils/widget-tween.util';
import { ringArc } from '../shared/dial-geometry';
import { DecimalPipe } from '@angular/common';

interface ISVGRotationObject {
  oldValue: number,
  newValue: number,
}

/** Wind sector edges and middle, in degrees. */
interface ISectorAngles { min: number; mid: number; max: number; }

/** Tween names: one per animated element. */
const TWEEN = 'windsteer';

/** Dial radius as a share of the tile's shorter side (bezel r 499 in the 1028 viewBox). */
const DIAL_RADIUS_SHARE = 499 / 1028;
/** Corner readout height in value font sizes: label 0.42, then the value line, with a 0.07 gap. */
const CORNER_HEIGHT_EM = 0.42 + 1 + 0.07;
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
  protected readonly sailSetupEnabled = input.required<boolean>();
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

  /**
   * Corner readout sizes: each as large as fits in its corner of the tile, without reaching the
   * dial (which keeps its size) or the middle of the tile (so readouts never overlap). Widths are
   * measured on the text with every digit as 8, so sizes don't jump as values change.
   */
  protected readonly cornerSizes = computed<ICornerSizes>(() => {
    const { width, height } = this.tileSize();
    const pad = this.cornerPad();
    const fit = (label: string, value: number, unit: string) => this.fitCorner(width, height, pad,
      Math.max(textWidthEm(label, 'bold') * 0.42,
        textWidthEm(value.toFixed(1).replace(/\d/g, '8'), 'bold') + (unit ? 0.12 + textWidthEm(unit) * 0.4 : 0)));
    return {
      aws: fit('AWS', this.appWindSpeed(), this.appWindSpeedUnit()),
      tws: fit('TWS', this.trueWindSpeed(), this.trueWindSpeedUnit()),
      depth: fit('Depth', this.depth(), this.depthUnit()),
      speed: fit(this.speedLabel(), this.speed(), this.speedUnit()),
    };
  });

  protected compass: ISVGRotationObject = { oldValue: 0, newValue: 0 };
  protected twa: ISVGRotationObject = { oldValue: 0, newValue: 0 };
  protected awa: ISVGRotationObject = { oldValue: 0, newValue: 0 };
  protected wpt: ISVGRotationObject = { oldValue: 0, newValue: 0 };
  protected cog: ISVGRotationObject = { oldValue: 0, newValue: 0 };
  protected set: ISVGRotationObject = { oldValue: 0, newValue: 0 };
  private compassInitialized = false;
  private twaInitialized = false;
  private awaInitialized = false;
  private wptInitialized = false;
  private cogInitialized = false;
  private setInitialized = false;

  protected headingValue = signal<string>("--");
  private trueWindHeading = 0;
  protected waypointActive = signal<boolean>(false);

  // Laylines (close-hauled lines) and wind sectors: their paths are written to the DOM by the
  // tweens (widget-tween), not bound in the template.
  private portLaylinePrev = 0;
  private stbdLaylinePrev = 0;
  private portSectorPrev: ISectorAngles = { min: 0, mid: 0, max: 0 };
  private stbdSectorPrev: ISectorAngles = { min: 0, mid: 0, max: 0 };
  protected readonly sectorsVisible = signal(false);

  private readonly CENTER = 500;
  private readonly RADIUS = 350;
  private readonly ANIMATION_DURATION = 900;
  private readonly EPS_ANGLE = 1.0; // degrees, gate tiny animations

  /** Turns an element about the dial centre, animated (shortest way round) or at once. */
  private rotate(element: SVGGElement, from: number, to: number, animate = true): void {
    tweenValue(element, TWEEN, animate ? interpolateAngle(from, to) : () => to,
      animate ? this.ANIMATION_DURATION : 0,
      a => element.setAttribute('transform', `rotate(${a} ${this.CENTER} ${this.CENTER})`));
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
      this.headingValue();
      const text = this.headingText().nativeElement;
      const width = typeof text.getComputedTextLength === 'function' ? text.getComputedTextLength() : 0;
      this.headingDegree().nativeElement.setAttribute('x', (this.CENTER + width / 2 + 8).toFixed(1));
    });

    effect(() => {
      const waypoint = this.waypointEnabled();

      untracked(() => {
        this.waypointActive.set(waypoint);
      });
    });

    effect(() => {
      const modeEnabled = this.compassModeEnabled();
      const rawHeading = this.compassHeading();
      const heading = Number.isFinite(rawHeading) ? Math.round(rawHeading as number) : null;
      if (heading == null) return;

      untracked(() => {
        const dialHeading = modeEnabled ? heading : 0;
        const isFirstCompass = !this.compassInitialized;
        if (isFirstCompass) {
          this.compass.oldValue = dialHeading;
          this.compass.newValue = dialHeading;
          this.compassInitialized = true;
        } else {
          this.compass.oldValue = this.compass.newValue;
          this.compass.newValue = dialHeading;
        }
        this.headingValue.set(heading.toString());
        if (this.rotatingDial()?.nativeElement) {
          this.rotate(this.rotatingDial().nativeElement, -this.compass.oldValue, -this.compass.newValue, !isFirstCompass && this.compass.oldValue !== this.compass.newValue);
          // Heading affects dial-local geometry for laylines and sectors; refresh without animation
          this.updateCloseHauledLines(false);
          this.updateWindSectors(false);
        }
      });
    });

    effect(() => {
      const raw = this.courseOverGroundAngle();
      const cogAngle = Number.isFinite(raw as number) ? Math.round(raw as number) : null;
      const modeEnabled = this.compassModeEnabled();
      if (cogAngle == null) return;

      untracked(() => {
        const headingOffset = modeEnabled ? this.compass.newValue : 0;
        const nextCog = cogAngle - headingOffset;
        const isFirstCog = !this.cogInitialized;
        if (isFirstCog) {
          this.cog.oldValue = nextCog;
          this.cog.newValue = nextCog;
          this.cogInitialized = true;
        } else {
          this.cog.oldValue = this.cog.newValue;
          this.cog.newValue = nextCog;
        }
        if (this.cogIndicator()?.nativeElement) {
          this.rotate(this.cogIndicator().nativeElement, this.cog.oldValue, this.cog.newValue, !isFirstCog && this.cog.oldValue !== this.cog.newValue);
        }
      });
    });

    effect(() => {
      const bearing = this.waypointAngle();
      // Tracked too, so the marker appears as soon as waypoint data starts (not on the next bearing change).
      const wptEnabled = this.waypointEnabled();
      // The marker sits in the fixed indicator layer (above the wind markers), so like COG it is
      // drawn relative to the heading, and follows heading changes as well as bearing changes.
      const heading = this.compassModeEnabled() ? this.compassHeading() : 0;

      untracked(() => {
        if (bearing == null || !Number.isFinite(bearing)) {
          this.waypointActive.set(false);
          return;
        }
        const wptAngle = Math.round(bearing - (Number.isFinite(heading) ? heading : 0));

        if (wptEnabled) {
          this.waypointActive.set(true);
        } else {
          this.waypointActive.set(false);
        }
        const isFirstWaypoint = !this.wptInitialized;
        if (isFirstWaypoint) {
          this.wpt.oldValue = wptAngle;
          this.wpt.newValue = wptAngle;
          this.wptInitialized = true;
        } else {
          this.wpt.oldValue = this.wpt.newValue;
          this.wpt.newValue = wptAngle;
        }
        if (this.wptIndicator()?.nativeElement) {
          this.rotate(this.wptIndicator().nativeElement, this.wpt.oldValue, this.wpt.newValue, !isFirstWaypoint && this.wpt.oldValue !== this.wpt.newValue);
        }
      });
    });

    effect(() => {
      const raw = this.appWindAngle();
      const appWindAngle = Number.isFinite(raw as number) ? Math.round(raw as number) : null;
      if (appWindAngle == null) return;

      untracked(() => {
        const isFirstAwa = !this.awaInitialized;
        if (isFirstAwa) {
          this.awa.oldValue = appWindAngle;
          this.awa.newValue = appWindAngle;
          this.awaInitialized = true;
        } else {
          this.awa.oldValue = this.awa.newValue;
          this.awa.newValue = appWindAngle;
        }
        if (this.awaIndicator()?.nativeElement) {
          this.rotate(this.awaIndicator().nativeElement, this.awa.oldValue, this.awa.newValue, !isFirstAwa && this.awa.oldValue !== this.awa.newValue);
        }
        // Laylines align to apparent wind; recompute on AWA
        this.updateCloseHauledLines(!isFirstAwa);
      });
    });

    effect(() => {
      const raw = this.trueWindAngle();
      const trueWindAngle = Number.isFinite(raw as number) ? Math.round(raw as number) : null;
      const modeEnabled = this.compassModeEnabled();
      if (trueWindAngle == null) return;

      untracked(() => {
        this.trueWindHeading = trueWindAngle;
        const headingOffset = modeEnabled ? (this.compass.newValue * -1) : 0;
        const nextTwa = this.addAngles(this.trueWindHeading, headingOffset);
        if (!this.twaInitialized) {
          this.twa.oldValue = nextTwa;
          this.twa.newValue = nextTwa;
          this.twaInitialized = true;
        } else {
          this.twa.oldValue = this.twa.newValue;
          this.twa.newValue = nextTwa;
        }
        if (this.twaIndicator()?.nativeElement) {
          this.rotate(this.twaIndicator().nativeElement, this.twa.oldValue, this.twa.newValue, this.twaInitialized && this.twa.oldValue !== this.twa.newValue);
        }
      });
    });

    // Recompute laylines when laylineAngle changes
    effect(() => {
      // read to establish dependency
      void this.laylineAngle();
      if (!this.closeHauledLineEnabled()) return;
      untracked(() => this.updateCloseHauledLines());
    });

  // Recompute laylines when AWA changes (already handled in AWA effect) and when laylineAngle changes (below)

    effect(() => {
      const raw = this.driftSet();
      const driftSet = Number.isFinite(raw as number) ? Math.round(raw as number) : null;
      if (driftSet == null) return;

      untracked(() => {
        if (!this.setInitialized) {
          this.set.oldValue = driftSet;
          this.set.newValue = driftSet;
          this.setInitialized = true;
        } else {
          this.set.oldValue = this.set.newValue;
          this.set.newValue = driftSet;
        }
        if (this.setIndicator()?.nativeElement) {
          this.rotate(this.setIndicator().nativeElement, this.set.oldValue, this.set.newValue, this.setInitialized && this.set.oldValue !== this.set.newValue);
        }
      });
    });

    // Ensure wind sectors update on min/mid/max or layline changes, and clear when disabled
    effect(() => {
      const enabled = this.windSectorEnabled();
      // establish dependencies without unused vars warnings
      void this.trueWindMinHistoric();
      void this.trueWindMidHistoric();
      void this.trueWindMaxHistoric();
      void this.laylineAngle();

      untracked(() => {
        if (!enabled) {
          // Stop any running sector animation and hide the sectors.
          stopTween(this.portSector().nativeElement, TWEEN);
          stopTween(this.stbdSector().nativeElement, TWEEN);
          this.sectorsVisible.set(false);
          // Shown again later: draw at the new wind at once, not sweeping from the old one.
          this.windSectorsInitialized = false;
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
    const heading = modeEnabled ? (Number(this.compass.newValue) || 0) : 0;
    const boatBase = modeEnabled ? (Number(this.awa.newValue) || 0) : 0;
    const lay = Number(this.laylineAngle()) || 0;
    const portLaylineRotate = modeEnabled
      ? this.addAngles(heading, this.addAngles(boatBase, lay * -1))
      : this.addAngles(boatBase, lay * -1);
    this.animateLayline(this.portLaylinePrev, portLaylineRotate, true, animate);
    this.portLaylinePrev = portLaylineRotate;

    // Animate Starboard Layline
    const stbdLaylineRotate = modeEnabled
      ? this.addAngles(heading, this.addAngles(boatBase, lay))
      : this.addAngles(boatBase, lay);
    this.animateLayline(this.stbdLaylinePrev, stbdLaylineRotate, false, animate);
    this.stbdLaylinePrev = stbdLaylineRotate;
  }

  /** Animates a layline from one dial angle to another (shortest way round), or draws it at once. */
  private animateLayline(from: number, to: number, isPort: boolean, withAnim = true) {
    const el = (isPort ? this.portLayline() : this.stbdLayline()).nativeElement;
    const animate = withAnim && this.angleGap(from, to) >= this.EPS_ANGLE;
    tweenValue(el, TWEEN, animate ? interpolateAngle(from, to) : () => to, animate ? this.ANIMATION_DURATION : 0,
      a => el.setAttribute('d', this.laylinePath(a)));
  }

  /** Straight line from the dial centre out to the layline radius, at a dial angle. */
  private laylinePath(angleDeg: number): string {
    const radian = (angleDeg * Math.PI) / 180;
    const x = Math.floor(this.RADIUS * Math.sin(radian) + this.CENTER);
    const y = Math.floor((this.RADIUS * Math.cos(radian) * -1) + this.CENTER);
    return `M ${this.CENTER},${this.CENTER} L ${x},${y}`;
  }

  private windSectorsInitialized = false;

  private updateWindSectors(animate = true) {
    if (
      !this.windSectorEnabled() ||
      this.trueWindMinHistoric() == null ||
      this.trueWindMidHistoric() == null ||
      this.trueWindMaxHistoric() == null
    ) {
      return;
    }

    const next: ISectorAngles = {
      min: this.trueWindMinHistoric() ?? 0,
      mid: this.trueWindMidHistoric() ?? 0,
      max: this.trueWindMaxHistoric() ?? 0
    };
    const first = !this.windSectorsInitialized;
    this.windSectorsInitialized = true;
    this.sectorsVisible.set(true);
    this.animateWindSector(first ? next : this.portSectorPrev, next, true, animate && !first);
    this.animateWindSector(first ? next : this.stbdSectorPrev, next, false, animate && !first);
    this.portSectorPrev = next;
    this.stbdSectorPrev = next;
  }

  /** Animates a wind sector between two sets of angles, or draws it at once. */
  private animateWindSector(from: ISectorAngles, to: ISectorAngles, isPort: boolean, withAnim = true) {
    const el = (isPort ? this.portSector() : this.stbdSector()).nativeElement;
    const smallMove =
      this.angleGap(from.min, to.min) < this.EPS_ANGLE &&
      this.angleGap(from.mid, to.mid) < this.EPS_ANGLE &&
      this.angleGap(from.max, to.max) < this.EPS_ANGLE;
    const animate = withAnim && !smallMove;
    // Each angle moves the short way round (359 -> 1 turns +2, not -358), so a sector crossing
    // north never sweeps the whole dial while it animates.
    const lerp = (t: number): ISectorAngles => ({
      min: from.min + angleTurn(from.min, to.min) * t,
      mid: from.mid + angleTurn(from.mid, to.mid) * t,
      max: from.max + angleTurn(from.max, to.max) * t,
    });
    tweenValue(el, TWEEN, animate ? (t => t) : () => 1, animate ? this.ANIMATION_DURATION : 0,
      t => el.setAttribute('d', this.computeSectorPath(lerp(t), isPort)));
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
    const fits = (size: number): boolean => {
      const x2 = pad + widthEm * size, y2 = pad + CORNER_HEIGHT_EM * size;
      if (x2 > cx - pad / 2 || y2 > cy - pad / 2) return false;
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
    for (const ref of [this.rotatingDial(), this.awaIndicator(), this.twaIndicator(), this.wptIndicator(), this.setIndicator(),
      this.cogIndicator(), this.portLayline(), this.stbdLayline(), this.portSector(), this.stbdSector()]) {
      if (ref?.nativeElement) stopTween(ref.nativeElement, TWEEN);
    }
  }

  /** Sum of two angles, 0-360. */
  private addAngles(a = 0, b = 0): number {
    return normalizeAngle(a + b);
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
    const heading = modeEnabled ? (Number(this.compass.newValue) || 0) : 0;
    const awaBase = Number(this.awa.newValue) || 0;
    // Dial-local = heading + boat-relative (AWA min/mid/max + lay offset)
    // When compass mode is off, position sectors relative to laylines (remove AWA base)
    const toDial = (a: number) => modeEnabled
      ? this.addAngles(heading, this.addAngles(a, offset))
      : this.addAngles(offset, this.addAngles(a, awaBase * -1));
    const mid = toDial(state.mid);
    const signed = (a: number) => angleTurn(mid, toDial(a));
    return ringArc(0, this.RADIUS, mid + signed(state.min), mid + signed(state.max));
  }
}
