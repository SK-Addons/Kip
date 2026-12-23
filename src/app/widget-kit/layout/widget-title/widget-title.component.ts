import { Component, computed, input } from '@angular/core';
import { paletteColorVar } from '../../../core/utils/theme-colors.util';

/**
 * The title of a widget: its font, colour and size, the same in every widget. The size is the user's choice
 * in Options > Display; the widget does not have to know it.
 *
 * Widgets with a title above their content use `widget-layout`, which shows this title and places the rest.
 * Use this component alone only for another arrangement. The nearest size container must then be the tile.
 *
 * @example
 * <widget-title text="TWS" [color]="colorRole()" />
 */
@Component({
  selector: 'widget-title',
  templateUrl: './widget-title.component.html',
  styleUrl: './widget-title.component.scss',
  host: { '[style.color]': 'cssColor()' }
})
export class WidgetTitleComponent {
  public readonly text = input.required<string>();
  /** Name of the widget's colour, as in its config: `blue`, `contrast`... */
  public readonly color = input<string>();
  /** The dim shade of the colour, so the title stays behind the reading. Off: the full colour. */
  public readonly dim = input(true);

  protected readonly cssColor = computed(() => paletteColorVar(this.color(), this.dim() ? 'dim' : 'full'));
}
