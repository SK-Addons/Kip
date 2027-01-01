import { Component, computed, input } from '@angular/core';
import type { Reading } from '../../../../widget-kit/runtime/widget-reading';
import { valueText } from '../notification-reading';
import { ZonesBarComponent } from '../../../shared/zones-bar/zones-bar.component';

/**
 * The value of a notification's path, in the middle of its space, with its zones at the bottom: a thin bar, to place it, not a gauge (NT-4). A boolean is On
 * or Off, and a text is smaller.
 *
 * @example <zoned-value [reading]="reading" label="House battery" />
 */
@Component({
  selector: 'zoned-value',
  templateUrl: './zoned-value.component.html',
  styleUrl: './zoned-value.component.scss',
  imports: [ZonesBarComponent]
})
export class ZonedValueComponent {
  public readonly reading = input.required<Reading<unknown>>();
  /** What the value is; empty when the card says it already. */
  public readonly label = input('');

  protected readonly text = computed(() => valueText(this.reading().value ?? '--'));
  protected readonly isText = computed(() => typeof this.reading().value === 'string');
}
