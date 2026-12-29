import { DestroyRef, Directive, computed, inject, input } from '@angular/core';
import { StaleGroup } from './stale-group';
import { isEmpty, isStale, type StaleInput } from './stale-reading';

/**
 * Marks a reading as stale: put it on the element that shows one path's reading (a value, or a
 * label and its value, or a gauge). While Signal K declares the path stale, one mask covers it: what is
 * under fades, and neither moves nor changes; screen readers hear "Stale data". Inside a
 * `kipStaleGroup` whose readings are all stale, the group shows the mask instead, and the widget
 * host when all the widget's data is stale. The look is in `styles-common/_stale-data.scss`; the
 * widget only shows the last good value, which the reading holds.
 *
 * @example
 * <div class="tile" [kipStale]="r.reading">
 *   <span class="label">{{ r.label }}</span><span class="value">{{ r.valueText }}</span>
 * </div>
 */
@Directive({
  selector: '[kipStale]',
  host: {
    'class': 'kip-stale-target',
    '[class.kip-stale-mask]': 'marked()',
    '[attr.aria-description]': "marked() ? 'Stale data' : null"
  }
})
export class StaleReadingDirective {
  /** The reading (`reading()`), its staleness (`update.staleness`), or a flag. */
  public readonly kipStale = input<StaleInput>(null);

  private readonly group = inject(StaleGroup, { optional: true });

  private readonly stale = computed(() => isStale(this.kipStale()));
  private readonly empty = computed(() => isEmpty(this.kipStale()));
  protected readonly marked = computed(() => this.stale() && !this.group?.covered());

  constructor() {
    if (this.group) inject(DestroyRef).onDestroy(this.group.register({ stale: this.stale, empty: this.empty }));
  }
}
