import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ISignalKDeltaMessage } from '../interfaces/signalk-interfaces';
import { SignalKTrafficService } from './signalk-traffic.service';

/** A message with these values and metadata paths. */
const message = (values: string[], meta: string[] = []): ISignalKDeltaMessage =>
  ({ updates: [{ values: values.map(path => ({ path, value: 1 })), meta: meta.map(path => ({ path, value: {} })) }] }) as unknown as ISignalKDeltaMessage;

describe('SignalKTrafficService', () => {
  let service: SignalKTrafficService;
  /** Gives the service what the browser measured. */
  let measured: (entries: { name: string, transferSize: number }[]) => void;

  beforeEach(() => {
    vi.stubGlobal('PerformanceObserver', class {
      public observe = vi.fn();
      public disconnect = vi.fn();
      constructor(callback: (list: { getEntries: () => unknown[] }) => void) {
        measured = entries => callback({ getEntries: () => entries });
      }
    });
    vi.useFakeTimers();
    TestBed.configureTestingModule({ providers: [SignalKTrafficService] });
    service = TestBed.inject(SignalKTrafficService);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('gives the size of each kind received in each second, then starts from zero', () => {
    service.count(message(['navigation.speedOverGround']), 200, true);
    service.count(message(['navigation.speedOverGround']), 100, false);
    service.count(message(['notifications.mob']), 50, true);
    service.count(message([], ['navigation.speedOverGround', 'navigation.headingTrue']), 400, true);
    vi.advanceTimersByTime(2000);

    expect(service.samples()).toMatchObject([
      { messages: 4, items: 5, size: { own: 200, others: 100, notifications: 50, metadata: 400, api: 0 } },
      { messages: 0, items: 0, size: { own: 0, others: 0, notifications: 0, metadata: 0, api: 0 } }
    ]);
  });

  it('shares a message between the kinds it holds, and loses none of its size', () => {
    service.count(message(['a', 'b', 'notifications.c'], ['a']), 400, true);
    service.count({ self: 'vessels.me' }, 90, false);
    vi.advanceTimersByTime(1000);

    expect(service.samples()[0].size).toEqual({ own: 290, others: 0, notifications: 100, metadata: 100, api: 0 });
  });

  it('adds the answers of the v2 API, and no other request', () => {
    measured([
      { name: 'http://boat:3000/signalk/v2/api/history/values?paths=a', transferSize: 5000 },
      { name: 'http://boat:3000/signalk/v2/api/vessels/self/autopilots', transferSize: 300 },
      { name: 'http://boat:3000/@mxtommy/kip/main.js', transferSize: 9000 }
    ]);
    vi.advanceTimersByTime(1000);

    expect(service.samples()[0]).toMatchObject({ messages: 0, size: { own: 0, api: 5300 } });
  });

  it('gives the traffic per second when the browser slows its timer', () => {
    service.count(message(['a', 'b']), 60_000, true);
    vi.setSystemTime(Date.now() + 59_000);
    vi.advanceTimersByTime(1000);

    expect(service.samples()).toHaveLength(1);
    expect(service.samples()[0]).toMatchObject({ messages: 0, size: { own: 1000 } });
  });

  it('keeps the last minute only', () => {
    vi.advanceTimersByTime(1000);
    const first = service.samples()[0];
    vi.advanceTimersByTime(100_000);

    expect(service.samples()).toHaveLength(62);
    expect(service.samples()).not.toContain(first);
  });
});
