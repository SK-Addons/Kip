import { DestroyRef, Directive, Injector, Signal, computed, inject, input } from '@angular/core';
import { StaleGroup, StaleMembers, type StaleMember } from './stale-group';

/**
 * Groups stale readings: put it on the element that holds several readings (a device row, a
 * tile, a card). When every `[kipStale]` reading (or nested group) inside it is stale, the group
 * shows one stale mask and the readings show none; otherwise each stale reading shows its own.
 * A reading whose path sent nothing yet does not count.
 * Readings join their nearest group through dependency injection, so a group also works around
 * readings drawn by a child component; the outermost groups join the widget host, which takes the
 * mask when all the widget's data is stale. A reading in an `ng-template` joins the group of the place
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
    '[class.kip-stale-mask]': 'marked()',
    '[attr.aria-description]': "marked() ? 'Stale data' : null"
  }
})
export class StaleGroupDirective implements StaleGroup {
  /** For `ngTemplateOutlet`: readings in a template declared outside the group join it through this. */
  public readonly injector = inject(Injector);
  private readonly parent = inject(StaleGroup, { optional: true, skipSelf: true });
  private readonly members = new StaleMembers();

  /**
   * True while the group shows something that is not a reading and still holds, such as an active
   * alarm lamp: then neither the group nor the card masks it, and each stale reading takes its own mask.
   */
  public readonly kipStaleGroupLive = input(false);

  private readonly live = computed(() => this.kipStaleGroupLive() || this.members.anyLive());
  private readonly empty = computed(() => !this.kipStaleGroupLive() && this.members.allEmpty());
  private readonly allStale = computed(() => !this.live() && this.members.allStale());

  /** True when this group shows the mask: all stale, and no enclosing group shows it already. */
  public readonly marked: Signal<boolean> = computed(() => this.allStale() && !this.parent?.covered());
  public readonly covered: Signal<boolean> = computed(() => this.marked() || !!this.parent?.covered());

  constructor() {
    if (this.parent) inject(DestroyRef).onDestroy(this.parent.register({ stale: this.allStale, live: this.live, empty: this.empty }));
  }

  /**
   * Adds a reading (or a nested group) to the group.
   *
   * @param member The reading or group.
   * @returns A function that removes it again.
   */
  public register(member: StaleMember): () => void {
    return this.members.add(member);
  }
}
