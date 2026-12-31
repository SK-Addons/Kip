import { Component, computed, inject, input } from '@angular/core';
import { widgetConfig } from '../../widget-kit/runtime/widget-runtime.directive';
import { WidgetDataDirective } from '../../widget-kit/runtime/widget-data.directive';
import { ITheme } from '../../core/theme/theme.service';
import { WidgetLayoutComponent } from '../../widget-kit/layout/layout.component';
import { WidgetFitTextComponent } from '../../widget-kit/layout/fit-text/fit-text.component';
import { combine, type Reading, readingText } from '../../widget-kit/runtime/widget-reading';
import { StaleReadingDirective } from '../../widget-kit/stale/stale-reading.directive';
import { DEFAULT_CONFIG } from './widget-position.config';

@Component({
  selector: 'widget-position',
  templateUrl: './widget-position.component.html',
  styleUrls: ['./widget-position.component.scss'],
  imports: [StaleReadingDirective, WidgetLayoutComponent, WidgetFitTextComponent]
})
export class WidgetPositionComponent {
  // Functional Host2 inputs provided by dashboard container
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  private readonly streams = inject(WidgetDataDirective);

  private readonly latitude = this.streams.reading('latPath');
  private readonly longitude = this.streams.reading('longPath');
  /** For the stale mask: a position with half of it stale is stale. */
  protected readonly position = computed(() => combine([this.latitude(), this.longitude()], (latitude, longitude) => [latitude, longitude]));

  private readonly normalizedConfig = widgetConfig(DEFAULT_CONFIG);

  protected readonly title = computed(() => this.normalizedConfig().title || 'Position');
  /** Name of the widget's colour. */
  protected readonly colorRole = computed(() => this.normalizedConfig().color ?? 'contrast');
  /** Line arrangement for widget-fit-text: latitude over longitude. */
  protected readonly candidates = computed(() => [[coordinateText(this.latitude(), 7), coordinateText(this.longitude(), 6)]]);
}

/** A coordinate in decimal degrees, with a point in every language, or as the unit writes it (`48° 51.40' N`). */
function coordinateText({ value, unit }: Reading, decimals: number): string {
  return typeof value === 'number' ? value.toFixed(decimals) + unit : readingText(value, decimals);
}
