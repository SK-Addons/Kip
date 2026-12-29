import { Component, OnChanges, SimpleChanges, OnInit, OnDestroy, input, ElementRef, viewChild } from '@angular/core';
import type { ITheme } from '../../../core/theme/theme.service';
import { ISkZone } from '../../../core/interfaces/signalk-interfaces';
import { zonesOnScale } from '../../../widget-kit/gauges/zones-highlight.util';
import { KipResizeObserverDirective } from '../../../core/utils/kip-resize-observer.directive';

interface SteelGaugeHandle {
  setValueAnimated?(value: number): void;
  setTitleString?(value: string): void;
  setBackgroundColor?(value: unknown): void;
  setFrameDesign?(value: unknown): void;
  setValue?(value: number): void;
  getValue?(): number;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
declare let steelseries: any; // 3rd party global (loaded from asset in production build)

// Test/SSR safety: provide a minimal mock to avoid ReferenceError when the real script isn't loaded (e.g., unit tests)
// Only defines the enum-like objects accessed at module evaluation time. Runtime drawing logic won't run in specs.
if (typeof steelseries === 'undefined') {
  (globalThis as unknown as Record<string, unknown>).steelseries = {
    BackgroundColor: {
      DARK_GRAY: 'darkGray', SATIN_GRAY: 'satinGray', LIGHT_GRAY: 'lightGray', WHITE: 'white', BLACK: 'black',
      BEIGE: 'beige', BROWN: 'brown', RED: 'red', GREEN: 'green', BLUE: 'blue', ANTHRACITE: 'anthracite',
      MUD: 'mud', PUNCHED_SHEET: 'punchedSheet', CARBON: 'carbon', STAINLESS: 'stainless', BRUSHED_METAL: 'brushedMetal',
      BRUSHED_STAINLESS: 'brushedStainless', TURNED: 'turned'
    },
    FrameDesign: {
      BLACK_METAL: 'blackMetal', METAL: 'metal', SHINY_METAL: 'shinyMetal', BRASS: 'brass', STEEL: 'steel', CHROME: 'chrome',
      GOLD: 'gold', ANTHRACITE: 'anthracite', TILTED_GRAY: 'tiltedGray', TILTED_BLACK: 'tiltedBlack', GLOSSY_METAL: 'glossyMetal'
    }
  };
}

export const SteelBackgroundColors = {
  'darkGray': steelseries.BackgroundColor.DARK_GRAY,
  'satinGray': steelseries.BackgroundColor.SATIN_GRAY,
  'lightGray': steelseries.BackgroundColor.LIGHT_GRAY,
  'white': steelseries.BackgroundColor.WHITE,
  'black': steelseries.BackgroundColor.BLACK,
  'beige': steelseries.BackgroundColor.BEIGE,
  'brown': steelseries.BackgroundColor.BROWN,
  'red': steelseries.BackgroundColor.RED,
  'green': steelseries.BackgroundColor.GREEN,
  'blue': steelseries.BackgroundColor.BLUE,
  'anthracite': steelseries.BackgroundColor.ANTHRACITE,
  'mud': steelseries.BackgroundColor.MUD,
  'punchedSheet': steelseries.BackgroundColor.PUNCHED_SHEET,
  'carbon': steelseries.BackgroundColor.CARBON,
  'stainless': steelseries.BackgroundColor.STAINLESS,
  'brushedMetal': steelseries.BackgroundColor.BRUSHED_METAL,
  'brushedStainless': steelseries.BackgroundColor.BRUSHED_STAINLESS,
  'turned': steelseries.BackgroundColor.TURNED
}

export const SteelFrameColors = {
'blackMetal': steelseries.FrameDesign.BLACK_METAL,
'metal': steelseries.FrameDesign.METAL,
'shinyMetal': steelseries.FrameDesign.SHINY_METAL,
'brass': steelseries.FrameDesign.BRASS,
'steel': steelseries.FrameDesign.STEEL,
'chrome': steelseries.FrameDesign.CHROME,
'gold': steelseries.FrameDesign.GOLD,
'anthracite': steelseries.FrameDesign.ANTHRACITE,
'tiltedGray': steelseries.FrameDesign.TILTED_GRAY,
'tiltedBlack': steelseries.FrameDesign.TILTED_BLACK,
'glossyMetal': steelseries.FrameDesign.GLOSSY_METAL
}

/** The inputs that only a new gauge shows. */
const REBUILT_ON = ['subType', 'barGauge', 'radialSize', 'decimals', 'units', 'zones', 'minValue', 'maxValue'] as const;

@Component({
  selector: 'gauge-steel',
  templateUrl: './gauge-steel.component.html',
  styleUrls: ['./gauge-steel.component.scss'],
  imports: [KipResizeObserverDirective]
})
export class GaugeSteelComponent implements OnInit, OnChanges, OnDestroy {
  protected readonly canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('gaugeCanvas');

  readonly widgetUUID = input<string | undefined>();
  readonly subType = input<string | undefined>(); // linear or radial
  readonly barGauge = input<boolean | undefined>();
  readonly radialSize = input<string | undefined>();
  readonly backgroundColor = input<string | undefined>();
  readonly frameColor = input<string | undefined>();
  readonly minValue = input<number | undefined>();
  readonly maxValue = input<number | undefined>();
  readonly decimals = input<number | undefined>();
  /** In the unit of the scale. */
  readonly zones = input<readonly ISkZone[] | undefined>();
  readonly title = input<string | undefined>();
  readonly units = input<string | undefined>();
  readonly value = input<number | undefined>();
  // eslint-disable-next-line @angular-eslint/no-input-rename
  readonly theme = input<ITheme | undefined>(undefined, { alias: "themeColors" });

  private gaugeStarted = false;
  private gauge: SteelGaugeHandle | null = null;
  private gaugeOptions: Record<string, unknown> = {};
  private latestSizeOptions: Record<string, number> = {};
  protected paddingTop = 0;
  private lastSizeSignature = '';
  private resizeTimer: number | null = null;

  ngOnInit(): void {
    this.buildOptions();
  }

  private buildOptions() {
    this.gaugeOptions = {};

    const minValue = this.minValue() ?? 0;
    const maxValue = this.maxValue() ?? 100;

    //minMax
    this.gaugeOptions['minValue'] = minValue;
    this.gaugeOptions['maxValue'] = maxValue;
    const decimals = this.decimals();
    this.gaugeOptions['lcdDecimals'] = decimals !== undefined && decimals !== null ? decimals : 2;

    //labels
    this.gaugeOptions['titleString'] = this.title() ?? '';
    this.gaugeOptions['unitString'] = this.units() ?? '';

    // Radial Arc size
    if (this.subType() == 'radial') {
      this.gaugeOptions['gaugeType'] = this.setGaugeType(this.radialSize());
    }

    // Zones
    const zones = this.zones();
    if (zones) {
      const theme = this.theme();
      // Drawn on a canvas, which does not read CSS variables.
      const colors: Partial<Record<ISkZone['state'], string>> = {
        emergency: theme?.zoneEmergency,
        alarm: theme?.zoneAlarm,
        warn: theme?.zoneWarn,
        alert: theme?.zoneAlert,
        nominal: theme?.zoneNominal
      };
      this.gaugeOptions['section'] = zonesOnScale(zones, minValue, maxValue)
        .map(({ from, to, state }) => steelseries.Section(from, to, colors[state] ?? 'rgba(0,0,0,0)'));
      this.gaugeOptions['area'] = [];
      this.gaugeOptions['useSectionColors'] = true;
    }

    //Colors
    const backgroundColor = this.backgroundColor();
    if (backgroundColor && backgroundColor in SteelBackgroundColors) {
      this.gaugeOptions['backgroundColor'] = SteelBackgroundColors[backgroundColor as keyof typeof SteelBackgroundColors];
    }
    const frameColor = this.frameColor();
    if (frameColor && frameColor in SteelFrameColors) {
      this.gaugeOptions['frameDesign'] = SteelFrameColors[frameColor as keyof typeof SteelFrameColors];
    }
    if (this.barGauge()) {
      this.gaugeOptions['valueColor'] = steelseries.ColorDef.GREEN;
    }

    //defaults
    this.gaugeOptions['lcdVisible'] = true;
    this.gaugeOptions['thresholdVisible'] = false;
    this.gaugeOptions['threshold'] = this.maxValue();
    this.gaugeOptions['ledVisible'] = false;

    // Keep the latest measured size across rebuilds.
    Object.assign(this.gaugeOptions, this.latestSizeOptions);
  }

  private setGaugeType(radialSize: string | undefined): unknown {
    switch (radialSize) {
      case 'quarter':
        return steelseries.GaugeType.TYPE1;
      case 'half':
        return steelseries.GaugeType.TYPE2;
      case 'three-quarter':
        return steelseries.GaugeType.TYPE3;
      case 'full':
      default:
        return steelseries.GaugeType.TYPE4;
    }
  }

  /** Makes the gauge, in place of the one there is. */
  private startGauge() {
    this.buildOptions();

    const id = this.widgetUUID();
    if (!id) return;

    this.gaugeStarted = true;
    const subType = this.subType();
    if (subType === 'radial') {
      this.gauge = new steelseries.Radial(id, this.gaugeOptions);
    } else if (subType === 'linear') {
      if (this.barGauge()) {
        this.gauge = new steelseries.LinearBargraph(id, this.gaugeOptions);
      } else {
        this.gauge = new steelseries.Linear(id, this.gaugeOptions);
      }
    }
    // A new gauge starts at the start of its scale, and a steady value sends no change.
    const value = this.value();
    if (value != null) this.gauge?.setValue?.(value);
  }

  onResized(event: ResizeObserverEntry):void {
    if (event.contentRect.height < 50 || event.contentRect.width < 50) return;
    const width = Math.floor(event.contentRect.width);
    const height = Math.floor(event.contentRect.height);
    // For both types: the type can change without a new size.
    this.latestSizeOptions = { size: Math.min(width, height), width, height };
    const signature = `${width}x${height}`;
    if (signature === this.lastSizeSignature) return; // no meaningful change
    this.lastSizeSignature = signature;
    if (this.resizeTimer) window.clearTimeout(this.resizeTimer);
    this.resizeTimer = window.setTimeout(() => {
      this.startGauge();
      this.resizeTimer = null;
    }, 120);
  }

  ngOnChanges(changes: SimpleChanges) {
    if (!this.gaugeStarted) { return; }
    // The library cannot change these on a gauge already drawn. A new one takes all the inputs.
    if (REBUILT_ON.some(name => changes[name])) {
      this.startGauge();
      return;
    }
    if (changes.value && changes.value.currentValue != null) {
      this.gauge?.setValueAnimated?.(changes.value.currentValue);
    }
    if (changes.title) {
      this.gauge?.setTitleString?.(changes.title.currentValue ?? '');
    }
    if(changes.backgroundColor && changes.backgroundColor.currentValue in SteelBackgroundColors) {
      this.gauge?.setBackgroundColor?.(SteelBackgroundColors[changes.backgroundColor.currentValue as keyof typeof SteelBackgroundColors]);
    }
    if(changes.frameColor && changes.frameColor.currentValue in SteelFrameColors) {
      this.gauge?.setFrameDesign?.(SteelFrameColors[changes.frameColor.currentValue as keyof typeof SteelFrameColors]);
    }
  }

  ngOnDestroy(): void {
    // Clear pending resize debounce callback so it cannot fire after destroy
    if (this.resizeTimer !== null) {
      window.clearTimeout(this.resizeTimer);
      this.resizeTimer = null;
    }

    // Stop any running animations before cleanup
    if (this.gauge && this.gauge.setValue) {
      // Call setValue to stop any running setValueAnimated animations
      const currentValue = this.gauge.getValue ? this.gauge.getValue() : this.value();
      this.gauge.setValue(currentValue ?? 0);
    }

    // Steelseries has no destroy method. An empty canvas gives its memory back at once; Safari on iOS can
    // keep it for a while after the element is gone.
    const canvas = this.canvasRef()?.nativeElement;
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
    // Null out gauge reference for GC
    this.gauge = null;
  }
}
