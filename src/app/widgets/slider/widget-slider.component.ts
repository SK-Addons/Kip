import { Component, effect, ElementRef, inject, OnDestroy, OnInit, signal, viewChild, input, untracked, computed } from '@angular/core';
import { Subject } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { debounceTime } from 'rxjs/operators';
import { SignalkRequestsService } from '../../core/services/signalk-requests.service';
import type { IWidgetPath, IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { WidgetDataDirective } from '../../core/directives/widget-data.directive';
import { ITheme } from '../../core/services/app-service';
import { controlColors } from '../../widget-kit/controls/control-colors';
import { WidgetLayoutComponent } from '../../widget-kit/layout/widget-layout/widget-layout.component';

/** Keyboard step as a share of the range. */
const KEY_STEP = 0.01;
/** Longest wait for a PUT to show in the server value, before any server value moves the knob again. */
const PUT_TIMEOUT_MS = 5000;
const KEY_PAGE_STEP = 0.1;

@Component({
  selector: 'widget-slider',
  templateUrl: './widget-slider.component.html',
  styleUrl: './widget-slider.component.scss',
  imports: [WidgetLayoutComponent],
})
export class WidgetSliderComponent implements OnInit, OnDestroy {
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();
  public static readonly DEFAULT_CONFIG: IWidgetSvcConfig = {
    supportAutomaticHistoricalSeries: false,
    displayName: 'Slider Label',
    filterSelfPaths: true,
    paths: {
      'gaugePath': {
        description: 'PUT Supported Numeric Path. IMPORTANT: Format must be set to (base)',
        path: null,
        source: null,
        pathType: 'number',
        isPathConfigurable: true,
        showPathSkUnitsFilter: false,
        pathSkUnitsFilter: null,
        showConvertUnitTo: false,
        convertUnitTo: undefined,
        supportsPut: true,
        sampleTime: 500
      }
    },
    displayScale: {
      lower: 0,
      upper: 1,
      type: 'linear'
    },
    sliderValueDisplay: 'percent',
    numDecimal: 2,
    color: 'contrast'
  };
  protected readonly runtime = inject(WidgetRuntimeDirective); // public for template access
  private readonly streams = inject(WidgetDataDirective);
  private readonly signalkRequestsService = inject(SignalkRequestsService);
  private readonly track = viewChild.required<ElementRef<HTMLElement>>('track');

  protected readonly cfg = computed<IWidgetSvcConfig>(() => this.runtime.options() ?? WidgetSliderComponent.DEFAULT_CONFIG);
  private readonly gaugePathConfig = computed<IWidgetPath | undefined>(() => {
    const paths = this.cfg().paths as Record<string, IWidgetPath> | undefined;
    return paths?.gaugePath;
  });
  protected readonly displayNameSafe = computed(() => this.cfg().displayName ?? 'Slider Label');
  private readonly displayScale = computed(() => ({
    lower: this.cfg().displayScale?.lower ?? 0,
    upper: this.cfg().displayScale?.upper ?? 1,
  }));

  /** Handle position as a fraction of the track (0-1). */
  protected readonly fraction = signal(0);
  /** False while the path has no reading (null, or none yet): the knob rests at the start, shows '--' and looks disabled. */
  protected readonly hasReading = signal(false);
  protected readonly percent = computed(() => Math.round(this.fraction() * 100));
  protected readonly percentText = computed(() => `${this.percent()}%`);
  /** Text in the knob: the percentage of the scale, the value with the configured decimals, or nothing. */
  protected readonly knobText = computed(() => {
    const display = this.cfg().sliderValueDisplay;
    if (!this.hasReading()) return display === 'none' ? '' : '--';
    switch (display) {
      case 'none': return '';
      case 'value': return this.value().toFixed(this.cfg().numDecimal ?? 2);
      default: return this.percentText();
    }
  });
  /** Knob text size: as large as fits the knob for the text's length. */
  protected readonly knobChars = computed(() => Math.max(3, this.knobText().length));
  /** Screen reader value text: the knob text, or the percentage when the knob shows nothing. */
  protected readonly ariaValueText = computed(() => this.hasReading() ? this.knobText() || this.percentText() : 'No reading');
  protected readonly value = computed(() => {
    const s = this.displayScale();
    return s.lower + (s.upper - s.lower) * this.fraction();
  });

  /** Name of the widget's colour. */
  protected readonly colorRole = computed(() => this.cfg().color ?? 'contrast');
  protected readonly colors = computed(() => controlColors(this.colorRole(), this.theme()));

  private isDragging = false;
  /** Last value from the server, also when it did not move the knob. */
  private serverValue: number | null = null;
  /**
   * Until then, the knob stays where the user put it, not to jump back: no server value moves it before the PUT
   * is answered, then only a changed one. A device can take some time to give its new value.
   */
  private holdUntil = 0;
  private isAnswered = true;
  private pendingRequestId: string | null = null;
  /** Last value sent in the current drag or key press, not to send it twice. Each new one can send any value. */
  private sentValue: number | null = null;
  /** The user's value, on each move and key press: it is sent when they pause. */
  private readonly userValue$ = new Subject<number>();

  constructor() {
    this.signalkRequestsService.subscribeRequest()
      .pipe(takeUntilDestroyed())
      .subscribe(request => {
        if (request.requestId === this.pendingRequestId && request.state !== 'PENDING') this.onAnswer(request.statusCode === 200);
      });

    effect(() => {
      const gaugePath = this.gaugePathConfig();
      if (!gaugePath?.path) return; // nothing to observe yet

      untracked(() => {
        this.streams.observe('gaugePath', (newValue) => this.onServerValue((newValue?.data?.value as number | null | undefined) ?? null));
      });
    });
  }

  ngOnInit(): void {
    this.userValue$.pipe(debounceTime(200)).subscribe(value => this.sendValue(value));
  }

  private onServerValue(value: number | null): void {
    const isChanged = value !== this.serverValue;
    this.serverValue = value;
    const isHeld = performance.now() < this.holdUntil && !(this.isAnswered && isChanged);
    if (this.isDragging || isHeld) return;
    this.holdUntil = 0;
    this.showServerValue();
  }

  private showServerValue(): void {
    this.hasReading.set(this.serverValue !== null);
    this.fraction.set(this.toFraction(this.serverValue ?? this.displayScale().lower));
  }

  private onAnswer(isAccepted: boolean): void {
    this.pendingRequestId = null;
    this.isAnswered = true;
    if (isAccepted) return;
    this.holdUntil = 0;
    // Back to the server value, or to "no reading" when the path has none.
    if (!this.isDragging) this.showServerValue();
  }

  /** Keeps the knob where the user put it until the server has the value. */
  private hold(): void {
    this.pendingRequestId = null;
    this.isAnswered = false;
    this.holdUntil = performance.now() + PUT_TIMEOUT_MS;
  }

  /** Sends the user's value, unless the current drag or key press has already sent it. */
  private sendValue(value: number): void {
    const path = this.gaugePathConfig()?.path;
    if (!path || value === this.sentValue) return;
    this.sentValue = value;
    this.hold();
    this.pendingRequestId = this.signalkRequestsService.putRequest(path, value, this.id(), `Slider Widget ${this.displayNameSafe()}`);
    if (!this.pendingRequestId) this.onAnswer(false);
  }

  private valueToSend(): number {
    const value = this.value();
    const scale = this.displayScale();
    // Snap to the exact bounds within 1% of either end.
    if (this.isWithinMargin(value, scale.lower)) return scale.lower;
    if (this.isWithinMargin(value, scale.upper)) return scale.upper;
    // Round like the knob shows it (at least 2 decimals).
    return parseFloat(value.toFixed(Math.max(2, this.cfg().numDecimal ?? 2)));
  }

  // --- pointer ------------------------------------------------------------

  protected onPointerDown(e: PointerEvent): void {
    this.isDragging = true;
    this.sentValue = null;
    (e.currentTarget as Element | null)?.setPointerCapture?.(e.pointerId);
    this.updateFromPointer(e);
    e.stopPropagation();
    e.preventDefault();
  }

  protected onPointerMove(e: PointerEvent): void {
    if (!this.isDragging) return;
    this.updateFromPointer(e);
  }

  protected onPointerEnd(): void {
    if (!this.isDragging) return;
    this.isDragging = false;
    this.sendValue(this.valueToSend());
  }

  // --- keyboard -----------------------------------------------------------

  protected onKeyDown(e: KeyboardEvent): void {
    const steps: Record<string, number> = {
      ArrowRight: KEY_STEP, ArrowUp: KEY_STEP, ArrowLeft: -KEY_STEP, ArrowDown: -KEY_STEP,
      PageUp: KEY_PAGE_STEP, PageDown: -KEY_PAGE_STEP,
    };
    let next: number | null = null;
    if (e.key in steps) next = this.fraction() + steps[e.key];
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = 1;
    if (next === null) return;
    e.preventDefault();
    this.hasReading.set(true);
    this.fraction.set(clamp01(next));
    this.sentValue = null;
    this.hold(); // already before the PUT: no server value between two key presses
    this.userValue$.next(this.valueToSend());
  }

  ngOnDestroy(): void {
    this.userValue$.complete();
  }

  private updateFromPointer(e: PointerEvent): void {
    const rect = this.track().nativeElement.getBoundingClientRect();
    if (!rect.width) return;
    this.hasReading.set(true);
    this.fraction.set(clamp01((e.clientX - rect.left) / rect.width));
    this.userValue$.next(this.valueToSend());
  }

  private toFraction(v: number): number {
    const s = this.displayScale();
    const range = s.upper - s.lower;
    return range ? clamp01((v - s.lower) / range) : 0;
  }

  private isWithinMargin(value: number, target: number): boolean {
    const scale = this.displayScale();
    const margin = (scale.upper - scale.lower) * 0.01; // 1% margin
    return Math.abs(value - target) <= margin;
  }
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}
