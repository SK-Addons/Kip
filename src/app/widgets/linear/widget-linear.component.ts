import { Component, computed, inject, input } from '@angular/core';
import { paletteColorVar } from '../../core/theme/theme-colors.util';
import { ITheme } from '../../core/theme/theme.service';
import { adjustLinearScaleAndMajorTicks } from '../../widget-kit/gauges/data-scales.util';
import { gaugeTweenMs } from '../../widget-kit/gauges/tween.util';
import { widgetConfig } from '../../widget-kit/runtime/widget-runtime.directive';
import { WidgetDataDirective } from '../../widget-kit/runtime/widget-data.directive';
import { BarGaugeComponent } from '../../widget-kit/gauges/bar-gauge/bar-gauge.component';
import { WidgetLayoutComponent } from '../../widget-kit/layout/layout.component';
import { DEFAULT_CONFIG } from './widget-linear.config';

@Component({
  selector: 'widget-gauge-ng-linear',
  templateUrl: './widget-linear.component.html',
  styleUrls: ['./widget-linear.component.scss'],
  imports: [BarGaugeComponent, WidgetLayoutComponent]
})
export class WidgetLinearComponent {
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  protected readonly cfg = widgetConfig(DEFAULT_CONFIG);
  protected readonly reading = inject(WidgetDataDirective).reading('gaugePath');

  protected readonly title = computed(() => this.cfg().title || 'Linear');
  /** Tick values; bar-gauge shows them only when ticks are enabled. */
  protected readonly scale = computed(() => adjustLinearScaleAndMajorTicks(this.cfg().displayScale?.lower ?? 0, this.cfg().displayScale?.upper ?? 100));
  protected readonly color = computed(() => paletteColorVar(this.cfg().color));
  protected readonly animationMs = computed(() => gaugeTweenMs(this.cfg().paths?.gaugePath?.sampleTime));
}
