import { signal } from '@angular/core';
import { Subject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UserActivationService } from '../../core/services/user-activation.service';
import { formatClock, playBeep } from './racing';

describe('playBeep', () => {
  afterEach(() => vi.unstubAllGlobals());

  // The module keeps one audio context for every beep, so this test follows it from the first beep to the tap.
  it('asks for a tap while the browser blocks the beeps, and starts the sound during the tap', async () => {
    const node = () => ({ connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn(), frequency: {}, gain: {} });
    const resume = vi.fn(() => Promise.reject(new DOMException('Blocked', 'NotAllowedError')));
    vi.stubGlobal('AudioContext', class {
      public state = 'suspended';
      public currentTime = 0;
      public destination = {};
      public resume = resume;
      public createOscillator = node;
      public createGain = node;
    });
    const activated$ = new Subject<void>();
    const activation = { request: vi.fn(), activated$, hasBeenActive: signal(false) };

    playBeep(440, 100, activation as unknown as UserActivationService);
    playBeep(440, 100, activation as unknown as UserActivationService);
    await Promise.resolve();

    expect(activation.request).toHaveBeenCalledTimes(1);
    expect(activation.request).toHaveBeenCalledWith('sound');

    resume.mockClear();
    activated$.next();

    expect(resume).toHaveBeenCalledTimes(1);
  });
});

describe('formatClock', () => {
  it.each([
    [59, '0:59'],
    [3600, '1:00:00'],
    [-75, '-1:15'],
    [Number.NaN, '-:--']
  ])('%s s', (seconds, expected) => {
    expect(formatClock(seconds)).toBe(expected);
  });
});
