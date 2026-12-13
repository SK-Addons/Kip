import { Component, ElementRef, input, viewChild, effect, computed, untracked, signal, OnDestroy } from '@angular/core';
import { interpolateAngle, interpolateValue, normalizeAngle, stopTween, tweenValue } from '../../core/utils/widget-tween.util';
import { TApMode } from '../../core/interfaces/signalk-autopilot-interfaces';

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

  protected compassAngle = signal<number>(0);
  protected awaAngle = signal<number>(0);
  private prevCompassAngle = 0;
  private prevAwaAngle = 0;
  private compassInitialized = false;
  private awaInitialized = false;
  private rudderInitialized = false;

  private lastRudderSigned = Number.NaN;
  protected oldRudderPrtAngle = 0;
  protected newRudderPrtAngle = 0;
  protected oldRudderStbAngle = 0;
  protected newRudderStbAngle = 0;

  protected apModeValue = signal<string>('');
  protected apModeValueAnnotation = signal<string>('');
  protected apModeValueDirection = signal<string>('');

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
    return this.roundDeg(target as number);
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
  // Integer degree rounding (changes <1° are ignored elsewhere)
  private roundDeg(v: number): number { return Math.round(v); }

  /** Turns an element about the dial centre, animated (shortest way round) or at once. */
  private rotate(element: Element, from: number, to: number, animate: boolean): void {
    tweenValue(element, TWEEN, animate ? interpolateAngle(from, to) : () => to, animate ? this.ANIMATION_DURATION : 0,
      a => element.setAttribute('transform', `rotate(${a} ${this.ROT_CENTER[0]} ${this.ROT_CENTER[1]})`));
  }

  /** Sets a rudder bar's width, animated or at once. */
  private rudderWidth(element: SVGRectElement, from: number, to: number, animate: boolean): void {
    tweenValue(element, TWEEN, interpolateValue(from, to), animate ? this.ANIMATION_DURATION : 0,
      w => element.setAttribute('width', `${Math.max(0, w)}`));
  }

  constructor() {

    effect(() => {
      const heading = this.compassHeading();
      if (!Number.isFinite(heading as number)) return;
      const next = this.roundDeg(heading);
      untracked(() => {
        const prev = this.prevCompassAngle;
        const isFirst = !this.compassInitialized;
        if (!this.compassInitialized) {
          this.prevCompassAngle = next;
          this.compassInitialized = true;
        } else if (prev === next) {
          return;
        } else {
          this.prevCompassAngle = next;
        }
        this.compassAngle.set(next);
        const dial = this.rotatingDial()?.nativeElement;
        if (!dial) return;
        this.rotate(dial, -prev, -next, !isFirst && prev !== next);
      });
    });

    effect(() => {
      const aWA = this.appWindAngle();
      if (!Number.isFinite(aWA as number)) return;
      const nextRaw = this.roundDeg(aWA);
      const next = normalizeAngle(nextRaw);
      untracked(() => {
        const prev = this.prevAwaAngle;
        const isFirst = !this.awaInitialized;
        if (!this.awaInitialized) {
          this.prevAwaAngle = next;
          this.awaInitialized = true;
        } else if (prev === next) {
          return;
        } else {
          this.prevAwaAngle = next;
        }
        this.awaAngle.set(next);
        const awaEl = this.awaIndicator()?.nativeElement;
        if (!awaEl) return;
        this.rotate(awaEl, prev, next, !isFirst && prev !== next);
      });
    });

    effect(() => {
      const rudderAngle = this.rudderAngle();
      if (!Number.isFinite(rudderAngle as number)) return;
      untracked(() => {
        this.updateRudderAngle(-rudderAngle);
      });
    });

    effect(() => {
      const state = this.apMode();
      const awaRaw = this.appWindAngle();
      const awa = Number.isFinite(awaRaw as number) ? this.roundDeg(awaRaw) : 0;
      let xteValue = this.courseXte();

      untracked(() => {
        switch (state) {
          case "auto":
          case "route": {
            let xte: string;
            let xteAnnotation: string;
            let xteDirection: string;

            if (xteValue < 0) {
              xteDirection = ' Port';
            } else if (xteValue > 0) {
              xteDirection = ' Stbd';
            } else {
              xteDirection = '';
            }

            xteValue = Math.abs(xteValue);
            if (xteValue > 185) {
              xte = (xteValue / 1852).toFixed(1);
              xteAnnotation = ' nm';
            } else {
              xte = xteValue.toFixed(0);
              xteAnnotation = ' m';
            }

            this.apModeValueAnnotation.set(xteAnnotation);
            this.apModeValue.set(xte);
            this.apModeValueDirection.set(xteDirection);
            break;
          }
          case "standby":
            this.apModeValueAnnotation.set('');
            this.apModeValue.set('');
            this.apModeValueDirection.set('');
            break;
          case "wind":
            this.apModeValueAnnotation.set(awa ? awa > 0 ? 'S' : 'P' : '');
            // The degree sign is drawn after the value, smaller (see the template).
            this.apModeValue.set(String(Math.abs(awa)));
            this.apModeValueDirection.set('');
            break;
          default:
            this.apModeValueAnnotation.set('');
            this.apModeValue.set('');
            this.apModeValueDirection.set('');
            break;
        }
      });
    });
  }

  private updateRudderAngle(newAngle: number): void {
    if (!Number.isFinite(newAngle)) return;
    const rounded = this.roundDeg(newAngle);
    if (this.lastRudderSigned === rounded) return;
    this.lastRudderSigned = rounded;
    const maxAngle = 30;
    const capped = Math.min(Math.abs(rounded), maxAngle) * this.DEG_TO_PX;
    const starboardEl = this.rudderStarboardRect().nativeElement;
    const portEl = this.rudderPortRect().nativeElement;

    const animate = this.rudderInitialized;
    this.rudderInitialized = true;
    const stb = rounded <= 0 ? capped : 0;
    const prt = rounded <= 0 ? 0 : capped;
    this.rudderWidth(starboardEl, this.oldRudderStbAngle, stb, animate);
    this.rudderWidth(portEl, this.oldRudderPrtAngle, prt, animate);
    this.oldRudderStbAngle = stb;
    this.oldRudderPrtAngle = prt;
  }

  ngOnDestroy(): void {
    for (const ref of [this.rotatingDial(), this.awaIndicator(), this.rudderPortRect(), this.rudderStarboardRect()]) {
      if (ref?.nativeElement) stopTween(ref.nativeElement, TWEEN);
    }
  }
}
