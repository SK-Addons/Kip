/**
 * Vibrates the device, where the browser can (Chrome on Android; not Safari, on iPhone and iPad). Before the user's
 * first touch of the page the browser refuses it: nothing happens then.
 *
 * @param durationMs How long, in ms.
 * @example
 * vibrate(15); // a short tick
 */
export function vibrate(durationMs: number): void {
  const nav = navigator as Partial<Navigator>;
  if (nav.vibrate && nav.userActivation?.hasBeenActive !== false) nav.vibrate(durationMs);
}
