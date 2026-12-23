import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { MatDialogRef } from '@angular/material/dialog';
import { Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppLifecycleService } from '../services/app-lifecycle.service';
import { DialogService } from '../services/dialog.service';
import { SoundService } from '../services/sound.service';
import { AuthenticationService } from './authentication.service';
import { StartupProblem, StartupRetryService } from './startup-retry.service';

const UNREACHABLE = 'Cannot reach the Signal K server.';

describe('StartupRetryService (R1 and R2 in session-scenarios.md)', () => {
  let retry: StartupRetryService;
  const identity = signal('user:skipper');
  const identityChanged$ = new Subject<void>();
  const resumed$ = new Subject<unknown>();
  const show = vi.fn<(text: string) => void>();
  const chime = vi.fn<(name: string) => void>();
  /** The messages opened, and the user's answer to the last one. */
  let messages: { told: string; closed: Subject<boolean>; close: ReturnType<typeof vi.fn> }[];
  const tryAgain = () => { const { closed } = messages[messages.length - 1]; closed.next(true); closed.complete(); };
  const wait = (seconds: number) => vi.advanceTimersByTimeAsync(seconds * 1000);

  /** A step that fails until `works` is set. */
  const failing = (told = UNREACHABLE) => {
    const step = { works: false, told, run: vi.fn(async () => {
      if (!step.works) throw new StartupProblem(step.told);
      return 'done';
    }) };
    return step;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    show.mockClear();
    chime.mockClear();
    identity.set('user:skipper');
    messages = [];
    const openStartupProblemDialog = (told: string) => {
      const closed = new Subject<boolean>();
      const message = { told, closed, close: vi.fn(() => { closed.next(false); closed.complete(); }) };
      messages.push(message);
      return { afterClosed: () => closed, close: message.close };
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthenticationService, useValue: { identity, identityChanged$ } },
        { provide: AppLifecycleService, useValue: { resumed$ } },
        { provide: DialogService, useValue: { openStartupProblemDialog } },
        { provide: SoundService, useValue: { chime } }
      ]
    });
    retry = TestBed.inject(StartupRetryService);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('gives what the step gives, and says nothing when it succeeds', async () => {
    expect(await retry.untilDone(async () => 7, show)).toBe(7);

    expect(show).not.toHaveBeenCalled();
    expect(messages).toEqual([]);
  });

  it('tries again after 3, 5 and 10 seconds under the spinner, then says what failed', async () => {
    const step = failing();
    void retry.untilDone(step.run, show);
    await wait(0);
    expect(show).toHaveBeenLastCalledWith(`${UNREACHABLE} Trying again...`);

    for (const [seconds, tries] of [[2, 1], [1, 2], [4, 2], [1, 3], [9, 3]]) {
      await wait(seconds);
      expect(step.run).toHaveBeenCalledTimes(tries);
      expect(messages).toEqual([]);
    }
    await wait(1);

    expect(step.run).toHaveBeenCalledTimes(4);
    expect(messages.map(({ told }) => told)).toEqual([UNREACHABLE]);
  });

  it('checks every 30 seconds behind the message, which stays, and goes on by itself once it works', async () => {
    const step = failing();
    const done = retry.untilDone(step.run, show);
    await wait(18);

    await wait(90);
    expect(step.run).toHaveBeenCalledTimes(7);
    expect(messages).toHaveLength(1);
    expect(messages[0].close).not.toHaveBeenCalled();

    step.works = true;
    await wait(30);
    expect(await done).toBe('done');
    expect(messages[0].close).toHaveBeenCalled();
  });

  it('makes one sound when the message shows and one when KIP goes on: none for the tries nor the checks', async () => {
    const step = failing();
    const done = retry.untilDone(step.run, show);
    await wait(17);
    expect(chime).not.toHaveBeenCalled();

    await wait(1 + 20 * 30);
    tryAgain();
    await wait(18 + 20 * 30);
    expect(chime.mock.calls).toEqual([['disconnected']]);

    step.works = true;
    await wait(30);
    await done;
    expect(chime.mock.calls).toEqual([['disconnected'], ['connected']]);
  });

  it('Try again starts over at once: the tries, then the message', async () => {
    const step = failing();
    void retry.untilDone(step.run, show);
    await wait(18);

    tryAgain();
    await wait(0);
    expect(step.run).toHaveBeenCalledTimes(5);
    expect(messages).toHaveLength(1);

    await wait(18);
    expect(messages).toHaveLength(2);
  });

  it('takes a Try again pressed while a check is under way', async () => {
    const step = failing();
    void retry.untilDone(step.run, show);
    await wait(18);
    let fail: () => void = () => undefined;
    step.run.mockImplementationOnce(() => new Promise((_, reject) => fail = () => reject(new StartupProblem(UNREACHABLE))));
    await wait(30);

    tryAgain();
    fail();
    await wait(0);

    expect(show).toHaveBeenLastCalledWith(`${UNREACHABLE} Trying again...`);
  });

  it('says the new problem when it changes: the server is back, but cannot read the configuration', async () => {
    const step = failing();
    void retry.untilDone(step.run, show);
    await wait(18);

    step.told = 'The Signal K server could not read your configuration.';
    await wait(30);

    expect(messages.map(({ told }) => told)).toEqual([UNREACHABLE, step.told]);
    expect(messages[0].close).toHaveBeenCalled();
  });

  it.each([
    ['KIP comes back to the screen', () => resumed$.next({})],
    ['the device is back on its network', () => window.dispatchEvent(new Event('online'))]
  ])('tries at once when %s', async (_, happens) => {
    const step = failing();
    const done = retry.untilDone(step.run, show);
    await wait(18);
    step.works = true;

    happens();

    expect(await done).toBe('done');
  });

  it('gives up for someone who is gone: their configuration is not needed any more', async () => {
    const step = failing();
    const done = retry.untilDone(step.run, show, 'user:skipper');
    await wait(18);

    identity.set('user:crew');
    identityChanged$.next();

    expect(await done).toBeNull();
    expect(step.run).toHaveBeenCalledTimes(4);
    expect(messages[0].close).toHaveBeenCalled();
  });

  it.each(['succeeds', 'fails'])('gives up at once for someone who went while a step that %s was under way', async how => {
    const done = retry.untilDone(async () => {
      identity.set('user:crew');
      if (how === 'fails') throw new StartupProblem(UNREACHABLE);
      return 'theirs';
    }, show, 'user:skipper');

    expect(await done).toBeNull();
    expect(show).not.toHaveBeenCalled();
  });

  it('does not hide a bug behind new tries', async () => {
    await expect(retry.untilDone(async () => { throw new TypeError('bug'); }, show)).rejects.toThrow('bug');
  });

  describe('the answer to a question', () => {
    const question = () => {
      const closed = new Subject<boolean>();
      return { closed, ref: { afterClosed: () => closed, close: vi.fn() } as unknown as MatDialogRef<unknown, boolean> };
    };

    it.each([true, false])('is the user\'s (%s)', async chosen => {
      const { closed, ref } = question();
      const answer = retry.answer(ref);
      closed.next(chosen);

      expect(await answer).toBe(chosen);
    });

    it('is no once someone else takes over, and the question goes', async () => {
      const { ref } = question();
      const answer = retry.answer(ref);
      identityChanged$.next();

      expect(await answer).toBe(false);
      expect(ref.close).toHaveBeenCalled();
    });
  });
});
