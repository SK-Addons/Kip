import type { InputInUseService } from './input-in-use.service';

/** On what was just tapped or clicked, for a moment: KIP's styles show it (`styles/interface/_states.scss`). */
const TAPPED_CLASS = 'kip-tapped';
/** How long it shows (ms). */
const SHOWN_MS = 200;
/** How long a tap shows before what replaces the page or the list it is on (ms). */
const SEEN_MS = 120;
/** What takes a click. `kip-tappable` marks what has no such role, as the row of a table. */
const TAPPABLE = 'button, a, [role="button"], [role="menuitem"], [role="option"], [role="radio"], [role="tab"], .kip-tappable';

/**
 * Shows a tap on what it lands on. With a finger, the browser's own pressed state (`:active`) starts at the touch, so it
 * would show under every finger that scrolls; a click comes only once the finger has left without scrolling.
 *
 * @param input What the user acts with: a key shows nothing, the focus does.
 * @param page The document whose clicks are watched.
 * @returns A function that stops it.
 * @example
 * inject(DestroyRef).onDestroy(showTaps(inject(InputInUseService)));
 */
export function showTaps(input: Pick<InputInUseService, 'isKeyboard'>, page: Document = document): () => void {
  const listeners = new AbortController();
  const timers = new Map<Element, ReturnType<typeof setTimeout>>();

  const onClick = ({ target }: MouseEvent): void => {
    const tapped = target instanceof Element && !input.isKeyboard() ? target.closest(TAPPABLE) : null;
    if (!tapped) return;
    clearTimeout(timers.get(tapped));
    tapped.classList.add(TAPPED_CLASS);
    timers.set(tapped, setTimeout(() => {
      tapped.classList.remove(TAPPED_CLASS);
      timers.delete(tapped);
    }, SHOWN_MS));
  };

  // Before the element's own listeners, which may stop the event.
  page.addEventListener('click', onClick, { capture: true, signal: listeners.signal });
  return () => {
    listeners.abort();
    timers.forEach((timer, element) => {
      clearTimeout(timer);
      element.classList.remove(TAPPED_CLASS);
    });
    timers.clear();
  };
}

/**
 * Waits for a tap to be seen, when what it opens takes the place of what was tapped. For a finger only: a mouse has shown
 * its press.
 *
 * @returns A promise that resolves once the tap has shown.
 * @example if (this.input.isTouch()) await tapSeen();
 */
export function tapSeen(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, SEEN_MS));
}
