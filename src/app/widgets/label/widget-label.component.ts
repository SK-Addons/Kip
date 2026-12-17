import { Component, computed, inject, input } from '@angular/core';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import { ITheme } from '../../core/services/app-service';
import { getColors } from '../../core/utils/themeColors.utils';
import { wrapCandidates } from '../../core/utils/widget-text.util';
import { WidgetFitTextComponent } from '../../widget-kit/layout/widget-fit-text/widget-fit-text.component';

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
  protected readonly runtime = inject(WidgetRuntimeDirective);

  // Static default config (legacy parity)
  public static readonly DEFAULT_CONFIG: IWidgetSvcConfig = {
    displayName: 'Static Label',
    color: 'green',
    bgColor: 'grey',
    noColor: false,
    noBgColor: true,
    wordWrap: false
  };

  // Text and colours follow the configuration and the theme as they change.
  protected readonly text = computed(() => this.runtime.options()?.displayName || '');
  protected readonly fgColor = computed(() => getColors(this.runtime.options()?.color ?? 'contrast', this.theme()).color);
  protected readonly bgColor = computed(() => getColors(this.runtime.options()?.bgColor ?? 'grey', this.theme()).color);
  protected readonly showBackground = computed(() => !this.runtime.options()?.noBgColor);

  protected readonly wordWrap = computed(() => !!this.runtime.options()?.wordWrap);

  /**
   * Line arrangements for widget-fit-text: one line, or with Word wrap, the words spread over
   * as many lines as give the largest text.
   */
  protected readonly candidates = computed(() => wrapCandidates(this.text().trim(), this.wordWrap() ? Infinity : 1));
}
