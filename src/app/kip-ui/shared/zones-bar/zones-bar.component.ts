import { Component, computed, input } from '@angular/core';
import type { Reading } from '../../../widget-kit/runtime/widget-reading';
import { zonesBar } from './zones-bar';

/**
 * Where a number is in its zones: a thin bar, not a gauge (NT-4). Nothing for a value without zones, or that is no number,
 * unless `showWithoutValue` asks for the zones alone. On another surface than a card's, give that surface in
 * `--kip-zones-bar-surface-color`.
 *
 * @example <zones-bar [reading]="reading" />
 */
@Component({
  selector: 'zones-bar',
  templateUrl: './zones-bar.component.html',
  styleUrl: './zones-bar.component.scss'
})
export class ZonesBarComponent {
  public readonly reading = input.required<Pick<Reading<unknown>, 'value' | 'zones' | 'range' | 'state'>>();
  /** Shows the zones, without a marker, while there is no number to place. */
  public readonly showWithoutValue = input(false);

  protected readonly bar = computed(() => {
    const { value, zones, range, state } = this.reading();
    const number = typeof value === 'number' ? value : null;
    return number !== null || this.showWithoutValue() ? zonesBar(number, zones, range, state) : null;
  });
  protected readonly limits = computed(() => this.bar()?.marks.map(({ text }) => text).sort((a, b) => parseFloat(a) - parseFloat(b)).join(', ') ?? '');
}
