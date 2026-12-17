import { Component, ElementRef, input, viewChild, effect, computed, untracked, signal, OnDestroy } from '@angular/core';
import { interpolateAngle, interpolateValue, normalizeAngle, stopTween, tweenTo } from '../../../core/utils/widget-tween.util';
import { rotate } from '../../../widget-kit/gauges/dial-geometry';
import { TApMode } from '../../../core/interfaces/signalk-autopilot-interfaces';

/** Tween name: one tween per animated element. */
const TWEEN = 'autopilot';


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
  protected readonly autopilotTarget = input.required<number>();
  protected readonly courseXte = input.required<number>();
  protected readonly compassHeading = input.required<number>();
  protected readonly headingDirectionTrue = input.required<boolean>();
  protected readonly appWindAngle = input.required<number>();
  protected readonly rudderAngle = input.required<number>();

  /** Heading readout: the latest rounded heading. */
  protected readonly compassAngle = signal<number>(0);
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
      case "auto":
      case "route": {
        const xteValue = this.courseXte();
        const direction = xteValue < 0 ? ' Port' : xteValue > 0 ? ' Stbd' : '';
        const xte = Math.abs(xteValue);
        return xte > 185
          ? { value: (xte / 1852).toFixed(1), unit: 'nm', side: '', direction }
          : { value: xte.toFixed(0), unit: 'm', side: '', direction };
      }
      case "wind": {
        const awaRaw = this.appWindAngle();
        const awa = Number.isFinite(awaRaw) ? Math.round(awaRaw) : 0;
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
    if (!Number.isFinite(target as number)) return null;
    return Math.round(target);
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
      if (!Number.isFinite(heading)) return;
      const next = Math.round(heading);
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
      if (!Number.isFinite(awa)) return;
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
      if (!Number.isFinite(rudderAngle)) return;
      untracked(() => this.updateRudderAngle(-rudderAngle));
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
