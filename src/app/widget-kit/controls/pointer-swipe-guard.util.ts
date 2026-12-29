export interface SwipeGuardOptions {
  /**
   * Distance in px before a gesture is considered a swipe.
   * Defaults to 30 to match existing boolean-switch behavior.
   */
  threshold?: number;
}

export interface SwipeGuard {
  onPointerDown(event: PointerEvent): void;
  /** Returns true once the gesture has moved past the threshold (a swipe). */
  onPointerMove(event: PointerEvent): boolean;
  /**
   * Returns true when the gesture should be treated as a click/tap: it started with a
   * pointerdown on this control and didn't move past the threshold.
   * Always resets the internal swipe state.
   */
  onPointerUp(event?: PointerEvent): boolean;
  /**
   * Cancels the current gesture and releases any pointer capture.
   */
  onPointerCancel(event?: PointerEvent): void;
}

export function createSwipeGuard(options: SwipeGuardOptions = {}): SwipeGuard {
  const threshold = options.threshold ?? 30;
  let isSwiping = false;
  // A pointerdown was seen on this control: a pointerup alone (a drag ending here) is no tap.
  let isPressed = false;
  let startX = 0;
  let startY = 0;
  let captureTarget: Element | null = null;
  let capturePointerId: number | null = null;

  const reset = () => {
    isSwiping = false;
    isPressed = false;
    startX = 0;
    startY = 0;
    captureTarget = null;
    capturePointerId = null;
  };

  const releaseCapture = (event?: PointerEvent) => {
    if (!captureTarget || capturePointerId === null || typeof captureTarget.releasePointerCapture !== 'function') return;
    try {
      if (!event || captureTarget.hasPointerCapture?.(capturePointerId)) captureTarget.releasePointerCapture(capturePointerId);
    } catch {
      // Ignore release errors
    }
  };

  return {
    onPointerDown(event: PointerEvent): void {
      isSwiping = false;
      isPressed = true;
      startX = event.clientX;
      startY = event.clientY;
      const target = event.currentTarget as Element | null;
      if (target && typeof (target as Element).setPointerCapture === 'function') {
        try {
          target.setPointerCapture(event.pointerId);
          captureTarget = target;
          capturePointerId = event.pointerId;
        } catch {
          // Ignore capture errors (e.g., pointer already captured)
        }
      }
    },
    onPointerMove(event: PointerEvent): boolean {
      const deltaX = Math.abs(event.clientX - startX);
      const deltaY = Math.abs(event.clientY - startY);
      if (isPressed && (deltaX > threshold || deltaY > threshold)) {
        isSwiping = true;
      }
      return isSwiping;
    },
    onPointerUp(event?: PointerEvent): boolean {
      releaseCapture(event);
      const shouldFire = isPressed && !isSwiping;
      reset();
      return shouldFire;
    },
    onPointerCancel(event?: PointerEvent): void {
      releaseCapture(event);
      reset();
    }
  };
}
