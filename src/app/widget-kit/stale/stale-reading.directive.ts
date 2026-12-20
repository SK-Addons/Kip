import { DestroyRef, Directive, computed, inject, input } from '@angular/core';
import { StaleGroup } from './stale-group';
import { isStale, type StaleInput } from './stale-reading';

/**
 * Marks a reading as stale: put it on the element that shows one path's reading (a value, or a
 * label and its value). While Signal K declares the path stale, the element and everything in it
 * turn grey and a marker shows beside it; screen readers hear "Stale data". Inside a
 * `kipStaleGroup` whose readings are all stale, the group shows the marker instead, and the widget
 * host when all the widget's data is stale. The look is
 * in `styles-common/_stale-data.scss`; the widget only shows the last good value
 * (`shownValue()`).
 *
 * @example
 * <div class="tile" [kipStale]="r.staleness">
 *   <span class="label">{{ r.label }}</span><span class="value">{{ r.valueText }}</span>
 * </div>
 */
@Directive({
  selector: '[kipStale]',
  host: {
    'class': 'kip-stale-target',
    '[class.kip-stale]': 'stale()',
    '[class.kip-stale-mark]': 'marked()',
    '[attr.aria-description]': "marked() ? 'Stale data' : null"
  }
})
export class StaleReadingDirective {
  /** The reading's staleness (`update.staleness`), or a flag. */
  public readonly kipStale = input<StaleInput>(null);
  /**
   * False: grey only, no marker, because an outer element that no group can reach carries it
   * (a table row whose cells are templates).
   */
  public readonly kipStaleMarker = input(true);

  private readonly group = inject(StaleGroup, { optional: true });

  protected readonly stale = computed(() => isStale(this.kipStale()));
  protected readonly marked = computed(() => this.stale() && this.kipStaleMarker() && !this.group?.marked());

  constructor() {
    if (this.group) inject(DestroyRef).onDestroy(this.group.register(this.stale));
  }
}
