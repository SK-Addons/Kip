import type { Signal } from '@angular/core';

/**
 * What a stale reading joins through dependency injection: the nearest `kipStaleGroup`, else the
 * widget host. While the group shows the marker, its members show none.
 */
export abstract class StaleGroup {
  /** True while this group shows the stale marker. */
  public abstract readonly marked: Signal<boolean>;

  /**
   * Adds a member (a reading or a nested group).
   *
   * @param stale The member's stale flag.
   * @returns A function that removes it again.
   */
  public abstract register(stale: Signal<boolean>): () => void;
}

/**
 * A group marked from outside, not from its members: the widget host provides one, marked while
 * all the widget's data is stale, so the card carries the only marker.
 *
 * @example
 * providers: [{ provide: StaleGroup, useFactory: () => new OuterStaleGroup(allStale) }]
 */
export class OuterStaleGroup extends StaleGroup {
  constructor(public readonly marked: Signal<boolean>) {
    super();
  }

  public register(): () => void {
    return () => undefined;
  }
}
