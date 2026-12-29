import { Component, computed, inject, input } from '@angular/core';
import { paletteColorVar } from '../../core/theme/theme-colors.util';
import { ITheme } from '../../core/theme/theme.service';
import { adjustLinearScaleAndMajorTicks, IScale } from '../../core/utils/data-scales.util';
import { gaugeTweenMs } from '../../core/utils/widget-tween.util';
import { widgetConfig } from '../../core/widget/widget-config';
import { WidgetDataDirective } from '../../core/widget/widget-data.directive';
import { SvgDialGaugeComponent } from '../../widget-kit/gauges/svg-dial-gauge/svg-dial-gauge.component';
import { DEFAULT_CONFIG } from './widget-gauge-ng-radial.config';

@Component({
  selector: 'widget-gauge-ng-radial',
  templateUrl: './widget-gauge-ng-radial.component.html',
  styleUrls: ['./widget-gauge-ng-radial.component.scss'],
  imports: [SvgDialGaugeComponent]
})
export class WidgetGaugeNgRadialComponent {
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
