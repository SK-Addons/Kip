import { Component, computed, input } from '@angular/core';
import { widgetConfig } from '../../widget-kit/runtime/widget-runtime.directive';
import { ITheme } from '../../core/theme/theme.service';
import { getColors } from '../../core/theme/theme-colors.util';
import { wrapCandidates } from '../../widget-kit/text/text.util';
import { WidgetFitTextComponent } from '../../widget-kit/layout/fit-text/fit-text.component';
import { DEFAULT_CONFIG } from './widget-label.config';

@Component({
  selector: 'widget-label',
  templateUrl: './widget-label.component.html',
  styleUrl: './widget-label.component.scss',
  imports: [WidgetFitTextComponent]
})
export class WidgetLabelComponent {
  // Functional inputs
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  // Runtime directive
  protected readonly config = widgetConfig(DEFAULT_CONFIG);

  // Text and colours follow the configuration and the theme as they change.
  protected readonly text = computed(() => this.config().title || '');
  protected readonly fgColor = computed(() => getColors(this.config().color ?? 'contrast', this.theme()).color);
  protected readonly bgColor = computed(() => getColors(this.config().bgColor ?? 'grey', this.theme()).color);
  protected readonly showBackground = computed(() => this.config().showBgColor === true);

  protected readonly wordWrap = computed(() => !!this.config().wordWrap);

  /**
   * Line arrangements for widget-fit-text: one line, or with Word wrap, the words spread over
   * as many lines as give the largest text.
   */
  protected readonly candidates = computed(() => wrapCandidates(this.text().trim(), this.wordWrap() ? Infinity : 1));
}
