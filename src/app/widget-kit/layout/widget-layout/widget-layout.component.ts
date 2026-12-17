import { Component, computed, input } from '@angular/core';
import { WidgetTitleComponent } from '../widget-title/widget-title.component';
import { paletteColorVar } from '../../../core/utils/themeColors.utils';

/**
 * The layout of a widget with a title on top: the standard padding, the title, and the content in the space
 * left. The widget writes its content only, in plain HTML or with other components.
 *
 * In the content, container units (`cqw`, `cqh`) are shares of the space under the title. The content
 * inherits the colour of the widget.
 *
 * @example
 * <widget-layout [titleText]="displayName()" [color]="colorRole()">
 *   <span widgetHeaderEnd>OCS</span> <!-- optional: at the right of the title -->
 *   <widget-fit-text [candidates]="[[valueText()]]" />
 * </widget-layout>
 */
@Component({
  selector: 'widget-layout',
  imports: [WidgetTitleComponent],
  templateUrl: './widget-layout.component.html',
  styleUrl: './widget-layout.component.scss'
})
export class WidgetLayoutComponent {
  /** The title; empty for a widget without one. */
  public readonly titleText = input('');
  /** Name of the widget's colour, as in its config: `blue`, `contrast`... */
  public readonly color = input<string>();

  protected readonly cssColor = computed(() => paletteColorVar(this.color()));
}
