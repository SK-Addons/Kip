import { booleanAttribute, Component, input } from '@angular/core';

/**
 * The options of a section, in two columns, or one on a phone. An option that takes the whole row says so itself
 * (`widget-option` with `takesFullRow()`); anything else that must, such as a hint or a list, sets `grid-column: 1 / -1`.
 *
 * @example <options-grid><widget-option [option]="option" [field]="field" /></options-grid>
 */
@Component({
  selector: 'options-grid',
  templateUrl: './options-grid.component.html',
  styleUrl: './options-grid.component.scss',
  host: { '[class.single]': 'single()' }
})
export class OptionsGridComponent {
  /** One column on every screen, for a section of half the width. */
  public readonly single = input(false, { transform: booleanAttribute });
}
