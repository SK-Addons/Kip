import { Component, computed, inject, input } from '@angular/core';
import { ITheme } from '../../core/theme/theme.service';
import { valueOnScale } from '../../core/utils/zones-highlight.util';
import { widgetConfig } from '../../core/widget/widget-config';
import { WidgetDataDirective } from '../../core/widget/widget-data.directive';
import { StaleReadingDirective } from '../../widget-kit/stale/stale-reading.directive';
import { GaugeSteelComponent } from './gauge-steel/gauge-steel.component';
import { DEFAULT_CONFIG } from './widget-gauge-steel.config';

@Component({
  selector: 'widget-gauge-steel',
  templateUrl: './widget-gauge-steel.component.html',
  styleUrls: ['./widget-gauge-steel.component.scss'],
  imports: [GaugeSteelComponent, StaleReadingDirective],
})
export class WidgetSteelGaugeComponent {
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  protected readonly cfg = widgetConfig(DEFAULT_CONFIG);
  protected readonly reading = inject(WidgetDataDirective).reading('gaugePath');

  protected readonly title = computed(() => this.cfg().title || 'Classic');
  protected readonly units = computed(() => this.cfg().paths?.gaugePath?.convertUnitTo ?? '');
  /** The same array from one value to the next: another one draws the whole gauge again. */
  protected readonly zones = computed(() => this.reading().zones);
  /** The gauge cannot hide its needle: with no value, it is at the start of the scale. */
  protected readonly value = computed(() => {
    const lower = this.cfg().displayScale?.lower ?? 0;
    return valueOnScale(this.reading().value, lower, this.cfg().displayScale?.upper ?? lower + 100) ?? lower;
  });
}
