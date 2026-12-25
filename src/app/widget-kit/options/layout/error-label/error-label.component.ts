import { Component, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

/**
 * The label of a tab or a section that holds an error, as Material's stepper shows a step in error: an error icon before
 * it, both in the error role, and "(has errors)" for a screen reader. Without an error, the label alone.
 *
 * @example <options-error-label [label]="tab.label" [invalid]="tab.invalid()" />
 */
@Component({
  selector: 'options-error-label',
  templateUrl: './error-label.component.html',
  styleUrl: './error-label.component.scss',
  imports: [MatIconModule],
  host: { '[class.invalid]': 'invalid()' }
})
export class ErrorLabelComponent {
  public readonly label = input.required<string>();
  public readonly invalid = input(false);
}
