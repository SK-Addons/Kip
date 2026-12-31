import { Component, computed, input } from '@angular/core';
import type { Reading } from '../../../../widget-kit/runtime/widget-reading';
import { zonesBar } from './zones-bar';

/**
 * Where a number is in its zones: a thin bar, not a gauge (NT-4). Nothing for a value without zones, or that is no number.
 *
 * @example <zones-bar [reading]="reading" />
 */
@Component({
  selector: 'zones-bar',
  templateUrl: './zones-bar.component.html',
  styleUrl: './zones-bar.component.scss'
})
export class ZonesBarComponent {
  public readonly reading = input.required<Reading<unknown>>();

  protected readonly bar = computed(() => {
    const { value, zones, range, state } = this.reading();
    return typeof value === 'number' ? zonesBar(value, zones, range, state) : null;
  });
  protected readonly limits = computed(() => this.bar()?.marks.map(({ text }) => text).sort((a, b) => parseFloat(a) - parseFloat(b)).join(', ') ?? '');
}
