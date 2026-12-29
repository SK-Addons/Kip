import { booleanAttribute, Component, computed, input } from '@angular/core';
import { zoneColorVar } from '../../../core/theme/theme-colors.util';
import { type Reading, readingText } from '../../../core/widget/widget-reading';
import { StaleReadingDirective } from '../../stale/stale-reading.directive';

/**
 * A reading as text: its value and unit, in the colour of its zone. While it is stale, the stale mask
 * covers it, or its `kipStaleGroup`. It takes the size, weight and colour of the text around it: style
 * the element itself, as any text. With no value it shows `--`.
 *
 * @example
 * <widget-value class="big" [reading]="voltage()" [decimals]="1" />
 * <widget-value class="details" plainUnit [reading]="power()" [decimals]="0" />
 */
@Component({
  selector: 'widget-value',
  templateUrl: './widget-value.component.html',
  styleUrl: './widget-value.component.scss',
  hostDirectives: [{ directive: StaleReadingDirective, inputs: ['kipStale: reading'] }],
  host: { '[style.color]': 'zoneColor()' }
})
export class WidgetValueComponent {
  /** The reading to show (`WidgetDataDirective.reading()`). */
  public readonly reading = input.required<Reading<unknown>>();
  /** Decimals of a number. */
  public readonly decimals = input(1);
  /** Fewest integer digits of a number, filled with zeros. */
  public readonly integers = input(1);
  /** The unit as the rest of the text, for a small detail; without it, smaller and in the dim colour. */
  public readonly plainUnit = input(false, { transform: booleanAttribute });

  protected readonly text = computed(() => readingText(this.reading().value, this.decimals(), this.integers()));
  protected readonly unitClass = computed(() => {
    if (this.plainUnit()) return 'plain-unit';
    return this.reading().unit === '°' ? 'kip-degree' : 'kip-unit';
  });
  /** The zone's colour; none in a normal zone: the colour of the text around. */
  protected readonly zoneColor = computed(() => zoneColorVar(this.reading().state));
}
