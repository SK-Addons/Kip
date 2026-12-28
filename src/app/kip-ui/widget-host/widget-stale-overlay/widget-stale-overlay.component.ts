import { Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import { formatStaleAge } from '../../../widget-kit/stale/stale-age';

const MINUTE_MS = 60_000;

/** How much the card's mask hides: `light` over controls, which stay readable; `none` leaves the masks to the widget's readings. */
export type StaleCardMask = 'full' | 'light' | 'none';

/**
 * Shown by the widget host on a card whose data is all stale: the stale mask over the card and, in
 * its bottom padding, one line with how long ago the widget last had data ("No data · 14 min ago").
 * Drawn outside the widget's content, so every widget gets it with no code. Lets touches through to
 * the card.
 */
@Component({
  selector: 'widget-stale-overlay',
  templateUrl: './widget-stale-overlay.component.html',
  styleUrl: './widget-stale-overlay.component.scss',
  host: { '[class]': 'mask()' }
})
export class WidgetStaleOverlayComponent {
  /** When the widget last had good data; null when unknown. */
  public readonly lastUpdate = input<Date | null>(null);

  /** The mask over the card. */
  public readonly mask = input<StaleCardMask>('full');

  /** Ticks once a minute while shown, for the "min ago" part. */
  private readonly now = signal(Date.now());

  protected readonly message = computed(() => {
    const at = this.lastUpdate();
    if (!at) return 'No data';
    return `No data · ${formatStaleAge(this.now() - at.getTime())}`;
  });

  constructor() {
    const timer = setInterval(() => this.now.set(Date.now()), MINUTE_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }
}
