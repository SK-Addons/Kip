import { Component, computed, inject, input } from '@angular/core';
import { widgetConfig } from '../../core/widget/widget-config';
import { WidgetDataDirective } from '../../core/widget/widget-data.directive';
import { ITheme } from '../../core/theme/theme.service';
import { WidgetLayoutComponent } from '../../widget-kit/layout/widget-layout/widget-layout.component';
import { wrapCandidates } from '../../core/utils/widget-text.util';
import { StaleReadingDirective } from '../../widget-kit/stale/stale-reading.directive';
import { WidgetFitTextComponent } from '../../widget-kit/layout/widget-fit-text/widget-fit-text.component';
import { DEFAULT_CONFIG } from './widget-text.config';

@Component({
  selector: 'widget-text',
  templateUrl: './widget-text.component.html',
  styleUrls: ['./widget-text.component.scss'],
  imports: [StaleReadingDirective, WidgetLayoutComponent, WidgetFitTextComponent]
})
export class WidgetTextComponent {
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();
  /** Any type of value is shown as text, numbers and booleans too. */
  protected readonly reading = inject(WidgetDataDirective).reading<unknown>('stringPath');
  private readonly normalizedConfig = widgetConfig(DEFAULT_CONFIG);

  protected readonly title = computed(() => this.normalizedConfig().title ?? 'Text');
  protected readonly valueText = computed(() => String(this.reading().value ?? '--'));
  /** Name of the widget's colour. */
  protected readonly colorRole = computed(() => this.normalizedConfig().color ?? 'contrast');

  /**
   * Line arrangements for widget-fit-text: the text on one line, or spread over two or three
   * (long texts) when that makes it larger.
   */
  protected readonly candidates = computed(() => wrapCandidates(this.valueText(), 3));
}
