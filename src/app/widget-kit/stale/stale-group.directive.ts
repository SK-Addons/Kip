import { DestroyRef, Directive, Injector, Signal, computed, inject, signal } from '@angular/core';
import { StaleGroup } from './stale-group';

/**
 * Groups stale readings: put it on the element that holds several readings (a device row, a
 * tile, a card). When every `[kipStale]` reading (or nested group) inside it is stale, the group
 * shows one stale marker and the readings show none; otherwise each stale reading shows its own.
 * Readings join their nearest group through dependency injection, so a group also works around
 * readings drawn by a child component; the outermost groups join the widget host, which takes the
 * marker when all the widget's data is stale. A reading in an `ng-template` joins the group of the place
 * the template is declared: when it is declared elsewhere, pass the group's `injector` to
 * `ngTemplateOutlet` (see the second example).
 *
 * @example
 * <div class="battery-row" kipStaleGroup>
 *   <span [kipStale]="b.voltageStale">{{ b.voltageText }}</span>
 *   <span [kipStale]="b.currentStale">{{ b.currentText }}</span>
 * </div>
 *
 * <div class="engine" kipStaleGroup #group="kipStaleGroup">
 *   <ng-container *ngTemplateOutlet="rpm; context: { $implicit: e }; injector: group.injector" />
 * </div>
 */
@Directive({
  selector: '[kipStaleGroup]',
  exportAs: 'kipStaleGroup',
  providers: [{ provide: StaleGroup, useExisting: StaleGroupDirective }],
  host: {
    'class': 'kip-stale-target',
    '[class.kip-stale]': 'allStale()',
    '[class.kip-stale-mark]': 'marked()',
    '[attr.aria-description]': "marked() ? 'Stale data' : null"
  }
})
export class StaleGroupDirective implements StaleGroup {
  /** For `ngTemplateOutlet`: readings in a template declared outside the group join it through this. */
  public readonly injector = inject(Injector);
  private readonly parent = inject(StaleGroup, { optional: true, skipSelf: true });
  private readonly members = signal<readonly Signal<boolean>[]>([]);

  /** True when the group has readings and all of them are stale. */
  public readonly allStale = computed(() => {
    const members = this.members();
    return members.length > 0 && members.every(stale => stale());
  });

  /** True when this group shows the marker: all stale, and no enclosing group shows it already. */
  public readonly marked: Signal<boolean> = computed(() => this.allStale() && !this.parent?.marked());

  constructor() {
    if (this.parent) inject(DestroyRef).onDestroy(this.parent.register(this.allStale));
  }

  /**
   * Adds a reading (or a nested group) to the group.
   *
   * @param stale The member's stale flag.
   * @returns A function that removes it again.
   */
  public register(stale: Signal<boolean>): () => void {
    this.members.update(members => [...members, stale]);
    return () => this.members.update(members => members.filter(member => member !== stale));
  }
}
