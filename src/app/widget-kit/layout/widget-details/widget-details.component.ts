import { Component, computed, input } from '@angular/core';
import type { Reading } from '../../../core/widget/widget-reading';
import { WidgetValueComponent } from '../widget-value/widget-value.component';

/** One reading of a line of details. */
export interface WidgetDetail {
  reading: Reading<unknown>;
  decimals: number;
}

/**
 * A line of small readings with a dot between them: `12.3 A · 160 W`. The ones without a value are left
 * out, and the element takes no place when there is none. A power goes to kW from 1000 W up. Each has its
 * own zone colour and stale mask; style the element itself, as any text.
 *
 * @example
 * <widget-details class="details" [details]="[{ reading: power(), decimals: 0 }, { reading: temperature(), decimals: 1 }]" />
 */
@Component({
  selector: 'widget-details',
  templateUrl: './widget-details.component.html',
  styleUrl: './widget-details.component.scss',
  imports: [WidgetValueComponent]
})
export class WidgetDetailsComponent {
  /** The readings, in order. */
  public readonly details = input.required<readonly WidgetDetail[]>();

  protected readonly shown = computed(() => this.details().filter(({ reading }) => reading.value !== null));
}
