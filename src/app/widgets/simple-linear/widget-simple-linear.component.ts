/**
 * Compact Linear: a large value over a thin horizontal bar, drawn with the bar gauge
 * (no ticks, no needle). Zones under the bar; bar and value take the zone colour.
 */
import { Component, computed, inject, input } from '@angular/core';
import { paletteColorVar } from '../../core/theme/theme-colors.util';
import type { ITheme } from '../../core/theme/theme.service';
import { gaugeTweenMs } from '../../widget-kit/gauges/tween.util';
import { widgetConfig } from '../../widget-kit/runtime/widget-runtime.directive';
import { WidgetDataDirective } from '../../widget-kit/runtime/widget-data.directive';
import { BarGaugeComponent } from '../../widget-kit/gauges/bar-gauge/bar-gauge.component';
import { WidgetLayoutComponent } from '../../widget-kit/layout/layout.component';
import { DEFAULT_CONFIG } from './widget-simple-linear.config';

@Component({
  selector: 'widget-simple-linear',
  templateUrl: './widget-simple-linear.component.html',
  styleUrls: ['./widget-simple-linear.component.scss'],
  imports: [BarGaugeComponent, WidgetLayoutComponent]
})
export class WidgetSimpleLinearComponent {
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  protected readonly cfg = widgetConfig(DEFAULT_CONFIG);
  protected readonly reading = inject(WidgetDataDirective).reading('gaugePath');

  /** Unit symbol, or its first letter with 'First Letter Only' ('°C' -> 'C'; '%' stays '%'). */
  protected readonly unit = computed(() => {
    const symbol = this.reading().unit;
    if (this.cfg().gauge.unitLabelFormat !== 'abr') return symbol;
    return symbol.match(/\p{L}/u)?.[0] ?? symbol;
  });
  protected readonly color = computed(() => paletteColorVar(this.cfg().color));
  protected readonly animationMs = computed(() => gaugeTweenMs(this.cfg().paths.gaugePath.sampleTime));
}
