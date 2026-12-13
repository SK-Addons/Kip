import { Component, effect, ElementRef, inject, OnDestroy, OnInit, signal, viewChild, input, untracked, computed } from '@angular/core';
import { DashboardService } from '../../core/services/dashboard.service';
import { Subject } from 'rxjs';
import { debounceTime, distinctUntilChanged, map } from 'rxjs/operators';
import { SignalkRequestsService } from '../../core/services/signalk-requests.service';
import type { IWidgetPath, IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { WidgetStreamsDirective } from '../../core/directives/widget-streams.directive';
import { ITheme } from '../../core/services/app-service';
import { getColors } from '../../core/utils/themeColors.utils';
import { WidgetTitleComponent } from '../../core/components/widget-title/widget-title.component';

/** Keyboard step as a share of the range. */
const KEY_STEP = 0.01;
/** After a user change, server values are ignored this long so the knob doesn't jump back before the PUT lands. */
const USER_HOLD_MS = 1500;
const KEY_PAGE_STEP = 0.1;

@Component({
  selector: 'widget-slider',
  templateUrl: './widget-slider.component.html',
  styleUrl: './widget-slider.component.scss',
  imports: [WidgetTitleComponent],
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
    enableTimeout: false,
    dataTimeout: 5,
    color: 'contrast'
  };
  protected readonly runtime = inject(WidgetRuntimeDirective); // public for template access
  private readonly streams = inject(WidgetStreamsDirective);
  protected readonly dashboard = inject(DashboardService);
  private readonly signalkRequestsService = inject(SignalkRequestsService);
  private readonly track = viewChild.required<ElementRef<HTMLElement>>('track');

  protected readonly cfg = computed<IWidgetSvcConfig>(() => this.runtime.options() ?? WidgetSliderComponent.DEFAULT_CONFIG);
  private readonly gaugePathConfig = computed<IWidgetPath | undefined>(() => {
    const paths = this.cfg().paths as Record<string, IWidgetPath> | undefined;
    return paths?.gaugePath;
  });
  protected readonly displayNameSafe = computed(() => this.cfg().displayName ?? 'Slider Label');
  private readonly displayScale = computed(() => {
    const scale = this.cfg().displayScale ?? WidgetSliderComponent.DEFAULT_CONFIG.displayScale!;
    return {
      ...scale,
      lower: scale.lower ?? 0,
      upper: scale.upper ?? 1,
    };
  });

  /** Handle position as a fraction of the track (0-1). */
  protected readonly fraction = signal(0);
  protected readonly percent = computed(() => Math.round(this.fraction() * 100));
  protected readonly percentText = computed(() => `${this.percent()}%`);
  /** Text in the knob: the percentage of the scale, the value with the configured decimals, or nothing. */
  protected readonly knobText = computed(() => {
    switch (this.cfg().sliderValueDisplay) {
      case 'none': return '';
      case 'value': return this.value().toFixed(this.cfg().numDecimal ?? 2);
      default: return this.percentText();
    }
  });
  /** Knob text size: as large as fits the knob for the text's length. */
  protected readonly knobChars = computed(() => Math.max(3, this.knobText().length));
  /** Screen reader value text: the knob text, or the percentage when the knob shows nothing. */
  protected readonly ariaValueText = computed(() => this.knobText() || this.percentText());
  protected readonly value = computed(() => {
    const s = this.displayScale();
    return s.lower + (s.upper - s.lower) * this.fraction();
  });

  protected readonly palette = computed(() => {
    const theme = this.theme();
    return theme ? getColors(this.cfg().color ?? 'contrast', theme) : null;
  });
  protected readonly labelColor = computed(() => this.palette()?.dim ?? '');

  private isDragging = false;
  private userHoldUntil = 0;
  private valueChange$ = new Subject<number>();

  constructor() {
    effect(() => {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const cfg = this.cfg();
      const gaugePath = this.gaugePathConfig();
      if (!gaugePath?.path) return; // nothing to observe yet

      untracked(() => {
        this.streams.observe('gaugePath', (newValue) => {
          // While dragging, and shortly after a change, the user's position wins over server values.
          if (this.isDragging || performance.now() < this.userHoldUntil) return;
          const v = newValue?.data?.value as number | null | undefined;
          this.fraction.set(this.toFraction(v ?? this.displayScale().lower));
        });
      });
    });
  }

  ngOnInit(): void {
    this.valueChange$
      .pipe(
        map((value) => {
          const scale = this.displayScale();
          // Snap to the exact bounds within 1% of either end.
          if (this.isWithinMargin(value, scale.lower)) {
            return scale.lower;
          } else if (this.isWithinMargin(value, scale.upper)) {
            return scale.upper;
          }
          // Round like the knob shows it (at least 2 decimals).
          return parseFloat(value.toFixed(Math.max(2, this.cfg().numDecimal ?? 2)));
        }),
        debounceTime(200),
        distinctUntilChanged()
      )
      .subscribe((value) => {
        this.sendValue(value);
      });
  }

  public sendValue(value: unknown): void {
    const path = this.gaugePathConfig()?.path;
    if (!path) {
      return;
    }
    this.signalkRequestsService.putRequest(
      path,
      value,
      this.id()
    );
  }

  // --- pointer ------------------------------------------------------------

  protected onPointerDown(e: PointerEvent): void {
    // Edit mode: the dashboard owns the gestures (resize, move, double tap for options).
    if (!this.dashboard.isDashboardStatic()) return;
    this.isDragging = true;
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
    this.userChange();
  }

  // --- keyboard -----------------------------------------------------------

  protected onKeyDown(e: KeyboardEvent): void {
    if (!this.dashboard.isDashboardStatic()) return;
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
    this.fraction.set(clamp01(next));
    this.userChange();
  }

  /** Queues the user's value for the debounced PUT and holds it against server values meanwhile. */
  private userChange(): void {
    this.userHoldUntil = performance.now() + USER_HOLD_MS;
    this.valueChange$.next(this.value());
  }

  ngOnDestroy(): void {
    this.valueChange$.complete();
  }

  private updateFromPointer(e: PointerEvent): void {
    const rect = this.track().nativeElement.getBoundingClientRect();
    if (!rect.width) return;
    this.fraction.set(clamp01((e.clientX - rect.left) / rect.width));
    this.valueChange$.next(this.value());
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
