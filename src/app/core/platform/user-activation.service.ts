import { DestroyRef, inject, Service, signal } from '@angular/core';
import { Observable, Subject } from 'rxjs';

/** What waits for the user to touch KIP: the sounds, or keeping the screen on. */
export type TActivationNeed = 'sound' | 'screen';

/**
 * A browser that holds the sounds or the video back may neither accept nor refuse, and some start them only after a
 * while (Firefox): a request without an answer for this long counts as refused.
 */
export const BLOCKED_AFTER_MS = 2000;

/**
 * The events that can count as the user's touch. A browser counts some of them only: Safari on iPhone counts a tap,
 * but not the end of a drag; others count a touch at its `pointerup`, a click at its press (`pointerup` comes just
 * after). One touch sends several of them: the first that the browser counts serves.
 */
const ACTIVATION_EVENTS = ['pointerup', 'touchend', 'click', 'keydown'] as const;

/**
 * Browsers let a page play sounds and keep the screen on only after the user touched it (a tap, a click or a key
 * press, not a drag). A service that the browser refused says what it waits for with `request()`. KIP then asks the user to touch
 * the screen, and at the next touch `activated$` tells the services to try again. The first touch of the page tells
 * them too: some browsers (Safari) start the audio only during a touch, even after it. One touch serves them all.
 *
 * @example
 * const activation = inject(UserActivationService);
 * activation.activated$.pipe(takeUntilDestroyed()).subscribe(() => void player.play());
 * player.play().catch(() => activation.request('sound'));
 */
@Service()
export class UserActivationService {
  /** What waits for the user's touch. */
  public readonly waiting = signal<readonly TActivationNeed[]>([]);
  /** True once the user touched KIP since it was loaded. */
  public readonly hasBeenActive = signal(
    (navigator as Partial<Navigator>).userActivation?.hasBeenActive ?? false
  );
  /** The requests that the browser has not answered yet. */
  private readonly unanswered = new Map<TActivationNeed, ReturnType<typeof setTimeout>>();
  private readonly activations = new Subject<void>();
  /**
   * Emits during the first touch of the page, and during a touch when something was waiting, or not answered yet. Try again at once, before
   * waiting for anything: the browser allows the request only while the touch is going on.
   */
  public readonly activated$: Observable<void> = this.activations.asObservable();
  private readonly touches = new Subject<void>();
  /** Emits during every touch that the browser counts, waited for or not. One touch can emit several times. */
  public readonly touched$: Observable<void> = this.touches.asObservable();

  constructor() {
    const listeners = new AbortController();
    const options = { capture: true, passive: true, signal: listeners.signal };
    for (const type of ACTIVATION_EVENTS) document.addEventListener(type, this.onActivation, options);
    inject(DestroyRef).onDestroy(() => {
      listeners.abort();
      this.unanswered.forEach(timer => clearTimeout(timer));
    });
  }

  /** Says that `need` waits for the user's touch. */
  public request(need: TActivationNeed): void {
    this.stopWaitingForAnswer(need);
    this.waiting.update(waiting => waiting.includes(need) ? waiting : [...waiting, need]);
  }

  /**
   * Says that the browser was just asked for `need`. Without an answer after `BLOCKED_AFTER_MS`, it waits for the user's
   * touch. An answer stops it, `request()` or `cancel()`, and so does a touch. Asking again meanwhile does not put it off.
   *
   * @param need What was asked for.
   * @param isBlocked Whether it is still wanted and missing, once the time is over.
   * @example
   * activation.requestIfBlocked('sound', () => context.state !== 'running');
   * void context.resume();
   */
  public requestIfBlocked(need: TActivationNeed, isBlocked: () => boolean): void {
    if (this.unanswered.has(need)) return;
    this.unanswered.set(need, setTimeout(() => {
      this.unanswered.delete(need);
      if (isBlocked()) this.request(need);
    }, BLOCKED_AFTER_MS));
  }

  /** Says that `need` no longer waits. */
  public cancel(need: TActivationNeed): void {
    this.stopWaitingForAnswer(need);
    this.waiting.update(waiting => waiting.includes(need) ? waiting.filter(item => item !== need) : waiting);
  }

  private stopWaitingForAnswer(need: TActivationNeed): void {
    clearTimeout(this.unanswered.get(need));
    this.unanswered.delete(need);
  }

  private readonly onActivation = (event: Event): void => {
    if (event instanceof KeyboardEvent && event.key === 'Escape') return; // Escape does not count as a touch
    if (!browserCountsTheTouch()) return; // the end of a drag on an iPhone: the browser still refuses
    const first = !this.hasBeenActive();
    this.hasBeenActive.set(true);
    if (first || this.waiting().length || this.unanswered.size) {
      [...this.unanswered.keys()].forEach(need => this.stopWaitingForAnswer(need));
      this.waiting.set([]); // what still fails asks again
      this.activations.next();
    }
    this.touches.next();
  };
}

/** Whether the browser counts the event being handled as the user's touch. A browser that cannot say counts it. */
function browserCountsTheTouch(): boolean {
  return (navigator as Partial<Navigator>).userActivation?.isActive ?? true;
}
