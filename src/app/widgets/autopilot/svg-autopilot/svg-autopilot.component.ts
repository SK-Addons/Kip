import { Component, ElementRef, inject, input, viewChild, effect, computed, untracked, signal, OnDestroy } from '@angular/core';
import { UnitsService } from '../../../core/data/units.service';
import { formatNumber } from '../../../core/utils/number-format.util';
import { interpolateAngle, normalizeAngle } from '../../../core/utils/angle.util';
import { interpolateValue, stopTween, tweenTo } from '../../../core/utils/widget-tween.util';
import { rotate } from '../../../widget-kit/gauges/dial-geometry';
import { TApMode } from '../autopilot.interfaces';

/** Tween name: one tween per animated element. */
const TWEEN = 'autopilot';

/** Corner readout with no reading. */
const NO_READOUT = { value: '--', unit: '', side: '', direction: '' };

@Component({
  selector: 'app-svg-autopilot',
  templateUrl: './svg-autopilot.component.svg',
  styleUrl: './svg-autopilot.component.scss',
  imports: []
})
export class SvgAutopilotComponent implements OnDestroy {
  private readonly rotatingDial = viewChild.required<ElementRef<SVGGElement>>('rotatingDial');
  private readonly awaIndicator = viewChild.required<ElementRef<SVGGElement>>('awaIndicator');
  private readonly rudderStarboardRect = viewChild.required<ElementRef<SVGRectElement>>('rudderStarboardRect');
  private readonly rudderPortRect = viewChild.required<ElementRef<SVGRectElement>>('rudderPortRect');

  protected readonly apMode = input<TApMode>('off-line');
  protected readonly targetPilotHeadingTrue = input.required<boolean>();
  /** Readings; null when there is none: the readout shows '--', the marker or bar goes. */
  protected readonly autopilotTarget = input.required<number | null>();
  protected readonly courseXte = input.required<number | null>();
  protected readonly compassHeading = input.required<number | null>();
  protected readonly headingDirectionTrue = input.required<boolean>();
  protected readonly appWindAngle = input.required<number | null>();
  protected readonly rudderAngle = input.required<number | null>();

  private readonly units = inject(UnitsService);

  /** Heading readout: the latest rounded heading; null with no reading. The dial then has its ticks only. */
  protected readonly compassAngle = signal<number | null>(null);
  /** The AWA marker shows only with a reading. */
  protected readonly hasAwa = computed(() => Number.isFinite(this.appWindAngle()));
  /** Angle the dial and AWA marker are drawn at now; null until drawn, so the next value is drawn at once. */
  private dialShown: number | null = null;
  private awaShown: number | null = null;
  /** Latest rounded AWA, to skip unchanged updates. */
  private awaTarget: number | null = null;

  /** Latest rounded rudder angle (signed), and the rudder bar widths drawn now (null until drawn). */
  private lastRudderSigned = Number.NaN;
  private readonly rudderShown: { stb: number | null; prt: number | null } = { stb: null, prt: null };

  /** Corner readout of the mode: cross-track error on a route, apparent wind in wind mode. */
  protected readonly apModeReadout = computed<{ value: string; unit: string; side: string; direction: string }>(() => {
    const state = this.apMode();
    switch (state) {
      case "route": {
        const xteValue = this.courseXte();
        if (xteValue == null || !Number.isFinite(xteValue)) return NO_READOUT;
        const direction = xteValue < 0 ? ' Port' : xteValue > 0 ? ' Stbd' : '';
        const xte = Math.abs(xteValue);
        return xte > 185
          ? { value: formatNumber(this.units.convertToUnit('nm', xte) ?? 0, 1), unit: 'nm', side: '', direction }
          : { value: formatNumber(xte, 0), unit: 'm', side: '', direction };
      }
      case "wind": {
        const awaRaw = this.appWindAngle();
        if (awaRaw == null || !Number.isFinite(awaRaw)) return NO_READOUT;
        const awa = Math.round(awaRaw);
        // The degree sign is drawn after the value, smaller (see the template).
        return { value: String(Math.abs(awa)), unit: '', side: awa ? awa > 0 ? 'S' : 'P' : '', direction: '' };
      }
      default:
        return { value: '', unit: '', side: '', direction: '' };
    }
  });

  protected lockedMode = computed(() => {
    const mode = this.apMode();
    if (mode === "auto" || mode === "compass") return `Heading Hold`;
    if (mode === "gps") return "GPS Hold";
    if (mode === "route" || mode === "nav") return `Track`;
    if (mode === "wind") return "Wind Hold";
    if (mode === "true wind") return "Wind True Hold";
    if (mode === "standby") return "Standby";
    return "Off-line";
  });
  protected lockedHdg = computed<number | null>(() => {
    const target = this.autopilotTarget();
    if (target == null || !Number.isFinite(target)) return null;
    const degrees = Math.round(target);
    // A wind target is an angle to a side; others are directions, from 0 to 359.
    return ['wind', 'true wind'].includes(this.apMode()) ? degrees : normalizeAngle(degrees);
  });
  protected lockedHdgAnnotation = computed(() => {
    const state = this.apMode();
    if (["route", "auto", "gps", "nav"].includes(state)) {
      return this.targetPilotHeadingTrue() ? 'True' : 'Mag';
    }
    if (["wind", "true wind"].includes(state)) {
      const hdg = this.lockedHdg() ?? null;
      if (hdg === null) return '';
      return hdg > 0 ? 'Stbd' : 'Port';
    }
    return '';
  });
  protected hdgDirectionTrue = computed(() => {
    return this.headingDirectionTrue() ? 'T' : 'M';
  });
  private readonly ANIMATION_DURATION = 1000; // unified animation duration (ms)
  private readonly DEG_TO_PX = 16.66666667; // 30° maps to 500px, so 1° = 500/30 = 16.6667px
  private readonly ROT_CENTER: [number, number] = [500, 560.061];

  constructor() {
    effect(() => {
      const heading = this.compassHeading();
      if (heading == null || !Number.isFinite(heading)) {
        // Without a heading, the dial has no labels: they would be wrong. The next heading is drawn at once.
        untracked(() => {
          const dial = this.rotatingDial().nativeElement;
          this.compassAngle.set(null);
          stopTween(dial, TWEEN);
          rotate(dial, 0, this.ROT_CENTER[0], this.ROT_CENTER[1]);
          this.dialShown = null;
        });
        return;
      }
      const next = normalizeAngle(Math.round(heading));
      untracked(() => {
        if (this.dialShown != null && this.compassAngle() === next) return;
        this.compassAngle.set(next);
        const dial = this.rotatingDial().nativeElement;
        tweenTo(dial, TWEEN, this.dialShown, normalizeAngle(-next), this.ANIMATION_DURATION, interpolateAngle, a => {
          this.dialShown = a;
          rotate(dial, a, this.ROT_CENTER[0], this.ROT_CENTER[1]);
        });
      });
    });

    effect(() => {
      const awa = this.appWindAngle();
      if (awa == null || !Number.isFinite(awa)) {
        // Hidden (see hasAwa): the next reading is drawn at once.
        untracked(() => {
          stopTween(this.awaIndicator().nativeElement, TWEEN);
          this.awaShown = null;
          this.awaTarget = null;
        });
        return;
      }
      const next = normalizeAngle(Math.round(awa));
      untracked(() => {
        if (this.awaTarget === next) return;
        this.awaTarget = next;
        const awaEl = this.awaIndicator().nativeElement;
        tweenTo(awaEl, TWEEN, this.awaShown, next, this.ANIMATION_DURATION, interpolateAngle, a => {
          this.awaShown = a;
          rotate(awaEl, a, this.ROT_CENTER[0], this.ROT_CENTER[1]);
        });
      });
    });

    effect(() => {
      const rudderAngle = this.rudderAngle();
      untracked(() => {
        if (rudderAngle == null || !Number.isFinite(rudderAngle)) this.clearRudder();
        else this.updateRudderAngle(-rudderAngle);
      });
    });
  }

  private updateRudderAngle(newAngle: number): void {
    const rounded = Math.round(newAngle);
    if (this.lastRudderSigned === rounded) return;
    this.lastRudderSigned = rounded;
    const maxAngle = 30;
    const capped = Math.min(Math.abs(rounded), maxAngle) * this.DEG_TO_PX;
    this.rudderWidth('stb', this.rudderStarboardRect().nativeElement, rounded <= 0 ? capped : 0);
    this.rudderWidth('prt', this.rudderPortRect().nativeElement, rounded <= 0 ? 0 : capped);
  }

  /** No rudder reading: no bars, and the next angle is drawn at once. */
  private clearRudder(): void {
    this.lastRudderSigned = Number.NaN;
    for (const [side, ref] of [['stb', this.rudderStarboardRect()], ['prt', this.rudderPortRect()]] as const) {
      stopTween(ref.nativeElement, TWEEN);
      ref.nativeElement.setAttribute('width', '0');
      this.rudderShown[side] = null;
    }
  }

  /** Sets a rudder bar's width, animated from its drawn width (at once the first time); unchanged bars are left alone. */
  private rudderWidth(side: 'stb' | 'prt', element: SVGRectElement, to: number): void {
    const from = this.rudderShown[side];
    if (from === to) return;
    tweenTo(element, TWEEN, from, to, this.ANIMATION_DURATION, interpolateValue, w => {
      this.rudderShown[side] = w;
      element.setAttribute('width', `${Math.max(0, w)}`);
    });
  }

  ngOnDestroy(): void {
    for (const ref of [this.rotatingDial(), this.awaIndicator(), this.rudderPortRect(), this.rudderStarboardRect()]) {
      stopTween(ref.nativeElement, TWEEN);
    }
  }
}
