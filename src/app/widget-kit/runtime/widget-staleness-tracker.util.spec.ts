import { describe, expect, it } from 'vitest';
import { WidgetStalenessTracker } from './widget-staleness-tracker.util';
import { FRESH_STALENESS, type IPathUpdate } from '../../core/data/data.service';

const fresh = (): IPathUpdate => ({ data: { value: 1, timestamp: new Date('2026-01-01T10:00:00Z') }, state: 'normal', staleness: FRESH_STALENESS, meta: null });
const stale = (lastReading: string): IPathUpdate =>
  ({ data: { value: null, timestamp: new Date(lastReading) }, state: 'normal', staleness: { stale: true, since: new Date('2026-01-01T11:00:00Z'), lastValue: null }, meta: null });

describe('WidgetStalenessTracker', () => {
  it('counts a path once the widget uses it, and follows its staleness', () => {
    const tracker = new WidgetStalenessTracker();
    tracker.arrive('k', 'a', fresh());
    tracker.arrive('k', 'b', stale('2026-01-01T10:00:00Z'));
    expect(tracker.counts()).toEqual({ stale: 0, used: 0 }); // not delivered yet

    tracker.delivered('k', 'a', true);
    tracker.delivered('k', 'b', true);
    expect(tracker.counts()).toEqual({ stale: 1, used: 2 });

    tracker.arrive('k', 'b', fresh());
    expect(tracker.counts()).toEqual({ stale: 0, used: 2 });
  });

  it('stops counting a path the widget does not use, and counts it with its last update once used again', () => {
    const tracker = new WidgetStalenessTracker();
    tracker.arrive('k', 'a', stale('2026-01-01T10:00:00Z'));
    tracker.delivered('k', 'a', true);
    tracker.delivered('k', 'a', false);
    expect(tracker.counts()).toEqual({ stale: 0, used: 0 });

    tracker.delivered('k', 'a', true); // e.g. the selection changed: no new update needed
    expect(tracker.counts()).toEqual({ stale: 1, used: 1 });
    expect([...tracker.latest('k').keys()]).toEqual(['a']);
  });

  it('gives the latest good reading among the stale paths', () => {
    const tracker = new WidgetStalenessTracker();
    tracker.arrive('k', 'a', stale('2026-01-01T10:00:00Z'));
    tracker.arrive('k', 'b', stale('2026-01-01T10:05:00Z'));
    tracker.delivered('k', 'a', true);
    tracker.delivered('k', 'b', true);

    expect(tracker.lastGoodReading()).toEqual(new Date('2026-01-01T10:05:00Z'));
  });

  it('forgets a key and its counts', () => {
    const tracker = new WidgetStalenessTracker();
    tracker.arrive('k', 'a', stale('2026-01-01T10:00:00Z'));
    tracker.arrive('j', 'b', fresh());
    tracker.delivered('k', 'a', true);
    tracker.delivered('j', 'b', true);

    tracker.forget('k');
    expect(tracker.counts()).toEqual({ stale: 0, used: 1 });
    tracker.forgetAll();
    expect(tracker.counts()).toEqual({ stale: 0, used: 0 });
  });

  it('writes the counts signal only when a count changes', () => {
    const tracker = new WidgetStalenessTracker();
    tracker.arrive('k', 'a', fresh());
    tracker.delivered('k', 'a', true);
    const before = tracker.counts();

    tracker.arrive('k', 'a', fresh());
    tracker.delivered('k', 'a', true);
    expect(tracker.counts()).toBe(before);
  });
});
