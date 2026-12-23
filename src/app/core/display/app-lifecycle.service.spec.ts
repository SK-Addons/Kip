import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppLifecycleService, IAppResume } from './app-lifecycle.service';

describe('AppLifecycleService', () => {
  let state: DocumentVisibilityState;

  /** What the browser does: it changes the state, then tells it. */
  const browserSets = (value: DocumentVisibilityState) => {
    state = value;
    document.dispatchEvent(new Event('visibilitychange'));
  };
  const create = () => {
    const service = TestBed.inject(AppLifecycleService);
    const resumes: IAppResume[] = [];
    service.resumed$.subscribe(resume => resumes.push(resume));
    return { service, resumes };
  };

  beforeEach(() => {
    state = 'visible';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => state);
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('follows whether KIP is shown', () => {
    const { service } = create();
    expect(service.visible()).toBe(true);

    browserSets('hidden');
    expect(service.visible()).toBe(false);

    browserSets('visible');
    expect(service.visible()).toBe(true);
  });

  it('tells when KIP comes back, and how long it was hidden', () => {
    const { resumes } = create();

    browserSets('hidden');
    vi.advanceTimersByTime(42_000);
    browserSets('visible');

    expect(resumes).toEqual([{ hiddenForMs: 42_000 }]);
  });

  it('counts from the start when KIP is loaded hidden', () => {
    state = 'hidden';
    const { service, resumes } = create();
    expect(service.visible()).toBe(false);

    vi.advanceTimersByTime(5_000);
    browserSets('visible');

    expect(resumes).toEqual([{ hiddenForMs: 5_000 }]);
  });

  it('tells nothing when the state does not change', () => {
    const { resumes } = create();

    browserSets('visible');

    expect(resumes).toEqual([]);
  });
});
