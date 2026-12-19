import { Component, DestroyRef, computed, inject, input, signal } from '@angular/core';

const MINUTE_MS = 60_000;

/**
 * Shown by the widget host on a card whose data is all stale: the stale marker along the card's
 * edge and, in its bottom padding, one line with how long ago the widget last had data
 * ("No data · 14 min ago"). Drawn outside the widget's content, so every widget
 * gets it with no code. Lets touches through to the card.
 */
@Component({
  selector: 'widget-stale-overlay',
  templateUrl: './widget-stale-overlay.component.html',
  styleUrl: './widget-stale-overlay.component.scss'
})
export class WidgetStaleOverlayComponent {
  /** When the widget last had good data; null when unknown. */
  public readonly lastUpdate = input<Date | null>(null);

  /** Ticks once a minute while shown, for the "min ago" part. */
  private readonly now = signal(Date.now());

  protected readonly message = computed(() => {
    const at = this.lastUpdate();
    if (!at) return 'No data';
    return `No data · ${formatAgo(this.now() - at.getTime())}`;
  });

  constructor() {
    const timer = setInterval(() => this.now.set(Date.now()), MINUTE_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }
}

/** How long ago, in whole minutes, hours or days. */
function formatAgo(elapsedMs: number): string {
  const minutes = Math.floor(Math.max(0, elapsedMs) / MINUTE_MS);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.floor(hours / 24)} d ago`;
}
