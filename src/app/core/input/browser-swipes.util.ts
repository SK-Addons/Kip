/** Distance (px) from the left or right side where the browser takes a swipe for back or forward. */
const SIDE_WIDTH = 30;
/** Distance (px) from the left or right side where Safari goes back or forward from the touch on: only refusing the touch keeps it. */
const SAFARI_SIDE_WIDTH = 20;
/** Distance (px) from the top where the browser takes a swipe for a reload. */
const TOP_HEIGHT = 50;
/** Movement (px) that makes a swipe. */
const SWIPE_DISTANCE = 10;

/**
 * Keeps the browser's own swipes from acting on KIP: back and forward in its history from the sides of the screen, and
 * reload from the top. Safari, also when KIP is installed as an app, decides on back and forward when the finger
 * touches: a touch that starts very near a side of the screen is refused, and makes no click.
 *
 * @param page The window whose touches are watched: KIP's, or the one of a page in an iframe.
 * @param frame The iframe of that page, which tells where the page is on the screen.
 * @returns A function that gives the swipes back to the browser.
 * @example
 * inject(DestroyRef).onDestroy(blockBrowserSwipes());
 */
export function blockBrowserSwipes(page: Window = window, frame?: Element): () => void {
  const listeners = new AbortController();
  const { signal } = listeners;
  // Only WebKit has gesture events: Safari, and every browser on iOS and iPadOS.
  const isSafari = 'GestureEvent' in window;
  let start: { x: number; y: number } | null = null;

  // Other code ends a drag with events of these types that have no touches.
  const onlyTouch = ({ touches }: TouchEvent): Touch | null => touches?.length === 1 ? touches[0] : null;
  const onScreen = ({ clientX, clientY }: Touch): { x: number; y: number } => {
    const { left, top } = frame?.getBoundingClientRect() ?? { left: 0, top: 0 };
    return { x: clientX + left, y: clientY + top };
  };
  const isNearSide = (x: number, width: number): boolean => x < width || x > window.innerWidth - width;

  const onStart = (event: TouchEvent): void => {
    const touch = onlyTouch(event);
    if (!touch) return;
    start = onScreen(touch);
    if (isSafari && isNearSide(start.x, SAFARI_SIDE_WIDTH)) event.preventDefault();
  };
  const onMove = (event: TouchEvent): void => {
    const touch = onlyTouch(event);
    if (!touch || !start) return;

    const point = onScreen(touch);
    const deltaX = Math.abs(point.x - start.x);
    const deltaY = Math.abs(point.y - start.y);
    const isFromSide = isNearSide(start.x, SIDE_WIDTH);
    if ((isFromSide && deltaX > SWIPE_DISTANCE && deltaX > deltaY) || (start.y < TOP_HEIGHT && deltaY > SWIPE_DISTANCE)) {
      event.preventDefault();
    }
  };
  /** One of two fingers lifts: the one that stays is no swipe. */
  const onEnd = (event: TouchEvent): void => {
    if (onlyTouch(event)) start = null;
  };

  // Capture: a group stops the touchstart of its widgets before it bubbles up.
  page.addEventListener('touchstart', onStart, { passive: false, capture: true, signal });
  page.addEventListener('touchmove', onMove, { passive: false, signal });
  page.addEventListener('touchend', onEnd, { signal });
  page.addEventListener('touchcancel', onEnd, { signal });
  return () => listeners.abort();
}
