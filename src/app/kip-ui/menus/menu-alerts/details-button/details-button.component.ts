import { Component, computed, input, output } from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatTooltip } from '@angular/material/tooltip';

/**
 * Details, at the end of the buttons of every card (NT-6): it asks for the other size of the card. No action of its own.
 *
 * @example <details-button [large]="large()" [inPlace]="inPlace()" [name]="title()" (pressed)="askDetails()" />
 */
@Component({
  selector: 'details-button',
  templateUrl: './details-button.component.html',
  styleUrl: './details-button.component.scss',
  imports: [MatIcon, MatIconButton, MatTooltip]
})
export class DetailsButtonComponent {
  /** The card is large now. */
  public readonly large = input(false);
  /** The card opens under itself, not with the panel. */
  public readonly inPlace = input(false);
  /** What the card is about, for the screen readers. */
  public readonly name = input.required<string>();
  public readonly pressed = output();

  protected readonly icon = computed(() => {
    if (this.inPlace()) return this.large() ? 'expand_less' : 'expand_more';
    return this.large() ? 'chevron_left' : 'chevron_right';
  });
}
