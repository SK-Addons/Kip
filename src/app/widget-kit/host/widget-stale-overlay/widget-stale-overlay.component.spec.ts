import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WidgetStaleOverlayComponent } from './widget-stale-overlay.component';

describe('WidgetStaleOverlayComponent', () => {
  afterEach(() => vi.useRealTimers());

  const render = (lastUpdate: Date | null) => {
    const fixture = TestBed.createComponent(WidgetStaleOverlayComponent);
    fixture.componentRef.setInput('lastUpdate', lastUpdate);
    fixture.detectChanges();
    return fixture;
  };
  /** The message line. */
  const text = (fixture: ReturnType<typeof render>) =>
    (fixture.nativeElement as HTMLElement).querySelector('.stale-message')?.textContent?.trim();
  const at = (h: number, m: number) => new Date(2026, 11, 19, h, m);

  it('says there is no data, and how long ago the widget last had data', () => {
    vi.useFakeTimers({ now: at(10, 16) });

    expect(text(render(at(10, 2)))).toBe('No data · 14 min ago');
  });

  it('keeps the elapsed time current while shown', async () => {
    vi.useFakeTimers({ now: at(10, 16) });
    const fixture = render(at(10, 2));

    await vi.advanceTimersByTimeAsync(60 * 60_000);
    fixture.detectChanges();

    expect(text(fixture)).toContain('1 h ago');
  });

  it('only says there is no data when the last update is unknown', () => {
    expect(text(render(null))).toBe('No data');
  });
});
