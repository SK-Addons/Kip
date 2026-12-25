import { Component, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

/**
 * A titled box of options: a 48px title bar, then its content. With an error inside, its title and its outline take the
 * error colour, so the user sees which section to look at.
 *
 * @example
 * <options-section label="Background Graph" [invalid]="field().invalid()">
 *   <options-grid>…</options-grid>
 * </options-section>
 */
@Component({
  selector: 'options-section',
  templateUrl: './options-section.component.html',
  styleUrl: './options-section.component.scss',
  imports: [MatIconModule],
  host: { '[class.invalid]': 'invalid()' }
})
export class OptionsSectionComponent {
  /** The title of the section. */
  public readonly label = input.required<string>();
  /** An option of the section has an error. */
  public readonly invalid = input(false);
}
