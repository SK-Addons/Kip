import { DestroyRef, inject, Service, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { interval } from 'rxjs';
import type { ISignalKDeltaMessage } from '../interfaces/signalk-interfaces';

/**
 * What the traffic is made of: the values of this vessel, the notifications, the metadata and the values of the other
 * vessels, all from the stream, then the answers to the v2 API requests.
 */
export const TRAFFIC_KINDS = ['own', 'notifications', 'metadata', 'others', 'api'] as const;
export type TTrafficKind = typeof TRAFFIC_KINDS[number];

/** What the Signal K server sent per second, at one moment. */
export interface ITrafficSample {
  /** When it was measured, in ms. */
  timestamp: number;
  /** Messages of the stream. */
  messages: number;
  /** Values, notifications and metadata items in these messages. */
  items: number;
  /**
   * Bytes received of each kind, per second. For the stream, its characters: Signal K sends little else than ASCII. The network's
   * own overhead is not in it, nor the gain when the server compresses its stream. For the API, what the browser
   * measured on the network, all at the moment when the answer ended.
   */
  size: Record<TTrafficKind, number>;
}

/** A chart of a minute needs one sample more than its seconds, for its line to reach both edges. */
const KEPT_SAMPLES = 62;

const nothing = (): Omit<ITrafficSample, 'timestamp'> =>
  ({ messages: 0, items: 0, size: { own: 0, others: 0, notifications: 0, metadata: 0, api: 0 } });

/**
 * Measures what `SignalKDeltaService` and the v2 APIs receive, for the traffic chart of Settings › Connectivity. It measures all the
 * time, so the chart opens with its last minute: a few additions per message, and one sample a second.
 *
 * @example inject(SignalKTrafficService).samples().at(-1)?.size.own
 */
@Service({ autoProvided: false })
export class SignalKTrafficService {
  private current = nothing();
  private measuredAt = Date.now();
  private readonly _samples = signal<readonly ITrafficSample[]>([]);
  /** The last minute, second by second, oldest first. */
  public readonly samples = this._samples.asReadonly();

  constructor() {
    const destroyRef = inject(DestroyRef);
    // The browser measures every answer itself: the requests need no change.
    const requests = new PerformanceObserver(list => {
      for (const entry of list.getEntries() as PerformanceResourceTiming[]) {
        if (entry.name.includes('/signalk/v2/api/')) this.current.size.api += entry.transferSize;
      }
    });
    requests.observe({ type: 'resource' });
    destroyRef.onDestroy(() => requests.disconnect());

    interval(1000).pipe(takeUntilDestroyed(destroyRef)).subscribe(() => {
      const timestamp = Date.now();
      // The browser slows the timers of a hidden page: what came in a minute must not count as one second's.
      const seconds = Math.max(timestamp - this.measuredAt, 1) / 1000;
      const { messages, items, size } = this.current;
      const sample: ITrafficSample = {
        timestamp, messages: Math.round(messages / seconds), items: Math.round(items / seconds), size: { ...size }
      };
      for (const kind of TRAFFIC_KINDS) sample.size[kind] /= seconds;
      this.measuredAt = timestamp;
      this.current = nothing();
      this._samples.update(samples => [...samples.slice(1 - KEPT_SAMPLES), sample]);
    });
  }

  /**
   * Adds a message to the current measure. The server nearly always sends one kind per message. A message with several
   * is shared between them by their number of items, as measuring each item would cost much more. A message without
   * any (the server's greeting, the reply to a request) counts with this vessel's.
   *
   * @param message The message received.
   * @param size Its length.
   * @param own Whether its context is this vessel.
   */
  public count(message: ISignalKDeltaMessage, size: number, own: boolean): void {
    const total = this.current;
    total.messages++;
    let values = 0;
    let notifications = 0;
    let metadata = 0;
    for (const update of message.updates ?? []) {
      metadata += update.meta?.length ?? 0;
      for (const { path } of update.values ?? []) {
        if (path.startsWith('notifications.')) notifications++;
        else values++;
      }
    }
    const items = values + notifications + metadata;
    if (!items) {
      total.size.own += size;
      return;
    }
    total.items += items;
    total.size[own ? 'own' : 'others'] += size * values / items;
    total.size.notifications += size * notifications / items;
    total.size.metadata += size * metadata / items;
  }
}
