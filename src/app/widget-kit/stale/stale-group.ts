import { computed, signal, type Signal } from '@angular/core';

/** What joins a stale group: a reading, or a nested group. */
export interface StaleMember {
  /** True while all it shows is stale. */
  readonly stale: Signal<boolean>;
  /** True while it also shows something that is not a reading and still holds (an active alarm lamp). */
  readonly live?: Signal<boolean>;
  /** True while its path sent nothing yet: it does not count for the group. */
  readonly empty?: Signal<boolean>;
}

/**
 * What a stale reading joins through dependency injection: the nearest `kipStaleGroup`, else the
 * widget host. While the group shows the mask, its members show none.
 */
export abstract class StaleGroup {
  /** True while a stale mask covers this group, its own or the one of a group around it. */
  public abstract readonly covered: Signal<boolean>;

  /**
   * Adds a member (a reading or a nested group).
   *
   * @param member The member.
   * @returns A function that removes it again.
   */
  public abstract register(member: StaleMember): () => void;
}

/** The members of a group, as they come and go. */
export class StaleMembers {
  private readonly members = signal<readonly StaleMember[]>([]);

  /** Adds a member; the function returned removes it again. */
  public add(member: StaleMember): () => void {
    this.members.update(members => [...members, member]);
    return () => this.members.update(members => members.filter(m => m !== member));
  }

  /** Whether some members are stale and all the others are empty. */
  public allStale(): boolean {
    const members = this.members().filter(member => !member.empty?.());
    return members.length > 0 && members.every(member => member.stale());
  }

  /** Whether there are members and none of their paths sent anything. */
  public allEmpty(): boolean {
    const members = this.members();
    return members.length > 0 && members.every(member => !!member.empty?.());
  }

  /** Whether a member shows something that must stay visible. */
  public anyLive(): boolean {
    return this.members().some(member => !!member.live?.());
  }
}

/**
 * A group marked from outside, not from its members' readings: the widget host provides one, marked
 * while all the widget's data is stale, so the card carries the only mask. While a member shows
 * something live, it leaves the masks to the members.
 *
 * @example
 * providers: [{ provide: StaleGroup, useFactory: () => new OuterStaleGroup(allStale) }]
 */
export class OuterStaleGroup extends StaleGroup {
  private readonly members = new StaleMembers();
  public readonly covered: Signal<boolean>;

  constructor(allStale: Signal<boolean>) {
    super();
    this.covered = computed(() => allStale() && !this.members.anyLive());
  }

  public register(member: StaleMember): () => void {
    return this.members.add(member);
  }
}
