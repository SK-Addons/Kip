import { Component, computed, inject, input } from '@angular/core';
import { paletteColorVar } from '../../core/theme/theme-colors.util';
import { ITheme } from '../../core/theme/theme.service';
import { adjustLinearScaleAndMajorTicks, IScale } from '../../widget-kit/gauges/data-scales.util';
import { gaugeTweenMs } from '../../widget-kit/gauges/tween.util';
import { widgetConfig } from '../../widget-kit/runtime/widget-runtime.directive';
import { WidgetDataDirective } from '../../widget-kit/runtime/widget-data.directive';
import { SvgDialGaugeComponent } from '../../widget-kit/gauges/svg-dial-gauge/svg-dial-gauge.component';
import { DEFAULT_CONFIG } from './widget-radial.config';

@Component({
  selector: 'widget-gauge-ng-radial',
  templateUrl: './widget-radial.component.html',
  styleUrls: ['./widget-radial.component.scss'],
  imports: [SvgDialGaugeComponent]
})
export class WidgetRadialComponent {
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  protected readonly cfg = widgetConfig(DEFAULT_CONFIG);
  protected readonly reading = inject(WidgetDataDirective).reading('gaugePath');

  protected readonly title = computed(() => this.cfg().title ?? 'Radial');
  protected readonly isCapacity = computed(() => this.cfg().gauge?.subType === 'capacity');
  protected readonly scale = computed<IScale>(() => {
    const lower = this.cfg().displayScale?.lower ?? 0;
    const upper = this.cfg().displayScale?.upper ?? 100;
    return this.isCapacity() ? { min: lower, max: upper, majorTicks: [] } : adjustLinearScaleAndMajorTicks(lower, upper);
  });

  /** Bar, needle and value, outside a zone. */
  protected readonly color = computed(() => paletteColorVar(this.cfg().color));
  /** Ring around the dial face. */
  protected readonly scaleColor = computed(() => paletteColorVar(this.cfg().color, 'dim'));
  protected readonly animationMs = computed(() => gaugeTweenMs(this.cfg().paths?.gaugePath?.sampleTime));
}
