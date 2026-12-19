import { Component, DestroyRef, computed, inject, input, signal } from '@angular/core';

const MINUTE_MS = 60_000;

/**
 * Shown by the widget host over a card whose data is all stale: a veil and a short message with
 * when the widget last had data ("Last update 10:02 · 14 min ago"). Lets touches through to the card.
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

  protected readonly lastUpdateText = computed(() => {
    const at = this.lastUpdate();
    if (!at) return '';
    return `Last update ${formatTime(at, this.now())} · ${formatAgo(this.now() - at.getTime())}`;
  });

  constructor() {
    const timer = setInterval(() => this.now.set(Date.now()), MINUTE_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }
}

/** The time of day; with the date when it is not today. */
function formatTime(at: Date, now: number): string {
  const time = at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return new Date(now).toDateString() === at.toDateString()
    ? time
    : `${at.toLocaleDateString([], { month: 'short', day: 'numeric' })} ${time}`;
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
