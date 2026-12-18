import { DestroyRef, inject, Service, signal } from '@angular/core';
import { Observable, Subject } from 'rxjs';

/** What waits for the user to touch KIP: the sounds, or keeping the screen on. */
export type TActivationNeed = 'sound' | 'screen';

/**
 * Browsers let a page play sounds and keep the screen on only after the user touched it (a tap, a click or a key
 * press). A service that the browser refused says what it waits for with `request()`. KIP then asks the user to touch
 * the screen, and at the next touch `activated$` tells the services to try again. One touch serves them all.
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
  private readonly activations = new Subject<void>();
  /**
   * Emits during the user's touch, when something was waiting. Try again at once, before waiting for anything: the
   * browser allows the request only while the touch is going on.
   */
  public readonly activated$: Observable<void> = this.activations.asObservable();

  constructor() {
    // A touch counts at its end, a click at its press: `pointerup` covers both, as the press came just before.
    const listeners = new AbortController();
    const options = { capture: true, passive: true, signal: listeners.signal };
    document.addEventListener('pointerup', this.onActivation, options);
    document.addEventListener('keydown', this.onActivation, options);
    inject(DestroyRef).onDestroy(() => listeners.abort());
  }

  /** Says that `need` waits for the user's touch. */
  public request(need: TActivationNeed): void {
    this.waiting.update(waiting => waiting.includes(need) ? waiting : [...waiting, need]);
  }

  /** Says that `need` no longer waits. */
  public cancel(need: TActivationNeed): void {
    this.waiting.update(waiting => waiting.includes(need) ? waiting.filter(item => item !== need) : waiting);
  }

  private readonly onActivation = (event: Event): void => {
    if (event instanceof KeyboardEvent && event.key === 'Escape') return; // Escape does not count as a touch
    this.hasBeenActive.set(true);
    if (!this.waiting().length) return;
    this.waiting.set([]); // what still fails asks again
    this.activations.next();
  };
}
