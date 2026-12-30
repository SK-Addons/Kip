import { Component, computed, input } from '@angular/core';
import type { Reading } from '../../../../widget-kit/runtime/widget-reading';
import { valueText } from '../notification-reading';
import { zonesBar } from './zones-bar';

/**
 * The value of a notification's path, centred over its zones: a thin bar, to place it, not a gauge (NT-4). A boolean is On
 * or Off, and a text is smaller.
 *
 * @example <zoned-value [reading]="reading" label="House battery" />
 */
@Component({
  selector: 'zoned-value',
  templateUrl: './zoned-value.component.html',
  styleUrl: './zoned-value.component.scss'
})
export class ZonedValueComponent {
  public readonly reading = input.required<Reading<unknown>>();
  /** What the value is; empty when the card says it already. */
  public readonly label = input('');

  protected readonly text = computed(() => valueText(this.reading().value));
  protected readonly isText = computed(() => typeof this.reading().value === 'string');
  protected readonly bar = computed(() => {
    const { value, zones, range, state } = this.reading();
    return typeof value === 'number' ? zonesBar(value, zones, range, state) : null;
  });
  protected readonly limits = computed(() => this.bar()?.marks.map(({ text }) => text).sort((a, b) => parseFloat(a) - parseFloat(b)).join(', ') ?? '');
}
