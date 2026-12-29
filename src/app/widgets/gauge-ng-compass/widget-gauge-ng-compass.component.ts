import { Component, computed, inject, input } from '@angular/core';
import { paletteColorVar } from '../../core/theme/theme-colors.util';
import { ITheme } from '../../core/theme/theme.service';
import { gaugeTweenMs } from '../../core/utils/widget-tween.util';
import { widgetConfig } from '../../core/widget/widget-config';
import { WidgetDataDirective } from '../../core/widget/widget-data.directive';
import { SvgCompassDialComponent } from '../../widget-kit/gauges/svg-compass-dial/svg-compass-dial.component';
import { DEFAULT_CONFIG } from './widget-gauge-ng-compass.config';

/** Angles from the bow, negative to port: shown from 0 to 360. */
const NEGATIVE_TO_PORT = [
  'self.environment.wind.angleApparent',
  'self.environment.wind.angleTrueGround',
  'self.environment.wind.angleTrueWater',
  'self.environment.wind.angleTrueWaterDamped',
  'self.performance.beatAngle',
  'self.performance.gybeAngle',
  'self.performance.targetAngle',
  'self.performance.optimumWindAngle'
];

@Component({
  selector: 'widget-gauge-ng-compass',
  imports: [SvgCompassDialComponent],
  templateUrl: './widget-gauge-ng-compass.component.html',
  styleUrl: './widget-gauge-ng-compass.component.scss'
})
export class WidgetGaugeNgCompassComponent {
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  protected readonly cfg = widgetConfig(DEFAULT_CONFIG);
  private readonly data = inject(WidgetDataDirective).reading<number>('gaugePath');
  private readonly pathConfig = computed(() => this.cfg().paths?.gaugePath);

  /** With its angle on the card, 0 to 360. */
  protected readonly reading = computed(() => {
    const reading = this.data();
    if (reading.value === null) return reading;
    const toPort = reading.value < 0 && NEGATIVE_TO_PORT.includes(this.pathConfig()?.path ?? '');
    const angle = toPort ? reading.value + 360 : reading.value;
    return { ...reading, value: Math.min(Math.max(angle, 0), 360) };
  });

  protected readonly title = computed(() => this.cfg().title ?? '');
  protected readonly mode = computed(() => this.cfg().gauge?.subType === 'marineCompass' ? 'card' : 'needle');
  protected readonly color = computed(() => paletteColorVar(this.cfg().color));
  protected readonly scaleColor = computed(() => paletteColorVar(this.cfg().color, 'dim'));
  protected readonly animationMs = computed(() => gaugeTweenMs(this.pathConfig()?.sampleTime, 50));
}
