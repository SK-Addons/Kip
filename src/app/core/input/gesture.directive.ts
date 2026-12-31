import { booleanAttribute, DestroyRef, Directive, ElementRef, inject, input, output } from '@angular/core';
import { DragStateService } from '../dashboard/drag-state.service';

/**
 * Touch long-press duration (ms) for widgets being edited. Gridstack arms a touch drag after a
 * 300 ms hold: this leaves time to start moving before the widget menu opens.
 */
export const WIDGET_EDIT_LONG_PRESS_MS = 1000;

/** Longest time (ms) between the two taps of a double tap with a finger. */
export const TOUCH_DOUBLE_TAP_MS = 300;

/** A place in the window, in pixels from its top left corner. */
export interface GesturePoint {
  x: number;
  y: number;
}

/** A kind of gesture that only one of several nested hosts recognizes. `press` is for long presses and double taps. */
type Lane = 'horizontal' | 'vertical' | 'press';

const MODE_LANES = {
  all: ['horizontal', 'vertical', 'press'],
  horizontal: ['horizontal'],
  dashboard: ['vertical', 'press'],
  press: ['press']
} as const satisfies Record<string, readonly Lane[]>;

/** How far a swipe goes at least, in pixels, and how long it lasts at most, in ms. */
export interface SwipeLimits {
  distance: number;
  duration: number;
}

/** A finger is never still: more room than with the other pointers. */
const SWIPE_LIMITS = {
  mouse: { distance: 15, duration: 400 },
  pen: { distance: 20, duration: 500 },
  touch: { distance: 30, duration: 600 }
} as const satisfies Record<string, SwipeLimits>;

/**
 * The limits of a swipe for a type of pointer: the same over the whole of KIP, dashboards and pages in iframes.
 *
 * @param pointerType The `pointerType` of a pointer event: `touch`, `pen`, or anything else for a mouse.
 * @returns How far and how fast the pointer goes for a swipe.
 * @example
 * const { distance, duration } = swipeLimitsFor(event.pointerType);
 */
export function swipeLimitsFor(pointerType: string): SwipeLimits {
  return pointerType === 'touch' || pointerType === 'pen' ? SWIPE_LIMITS[pointerType] : SWIPE_LIMITS.mouse;
}

/** Durations in ms, distances in pixels. */
interface Limits {
  swipe: SwipeLimits;
  pressDuration: number;
  /** How far the pointer can move during a long press. */
  pressSlop: number;
  doubleTapInterval: number;
  tapSlop: number;
}

const MOUSE_LIMITS: Limits = {
  swipe: SWIPE_LIMITS.mouse, pressDuration: 500, pressSlop: 2, doubleTapInterval: 250, tapSlop: 8
};
const PEN_LIMITS: Limits = {
  swipe: SWIPE_LIMITS.pen, pressDuration: 500, pressSlop: 2, doubleTapInterval: 250, tapSlop: 10
};
/** A finger is never still: more room than with the other pointers. */
const TOUCH_LIMITS: Omit<Limits, 'pressDuration'> = {
  swipe: SWIPE_LIMITS.touch, pressSlop: 16, doubleTapInterval: TOUCH_DOUBLE_TAP_MS, tapSlop: 20
};

/** How long (ms) after the release of a swipe its click can come. */
const CLICK_WAIT_MS = 300;

/** Movement (px) that tells a horizontal gesture from a vertical one. */
const AXIS_LOCK_DISTANCE = 6;

/** The directive that has each lane, per pointerdown: nested hosts all get the same event. */
const laneOwners = new WeakMap<Event, Partial<Record<Lane, GestureDirective>>>();

/** Double clicks that a host has taken: they also reach the hosts around it. */
const takenDoubleClicks = new WeakSet<Event>();

/** What is known of a gesture while the pointer is down. */
interface Gesture {
  pointerId: number;
  pointerType: string;
  limits: Limits;
  owners: Partial<Record<Lane, GestureDirective>>;
  start: GesturePoint;
  last: GesturePoint;
  startedAt: number;
  axis: Lane | null;
  isSecondTap: boolean;
  pressTimer?: ReturnType<typeof setTimeout>;
  /** Removes the listeners of the gesture. */
  listeners: AbortController;
}

function distance(a: GesturePoint, b: GesturePoint): number {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
}

/**
 * Recognizes swipes, long presses and double taps, with a finger, a pen or a mouse. One gesture calls a template
 * listener once. They are outputs, not DOM events: they do not bubble, and `addEventListener()` does not get them.
 *
 * - Among nested hosts, the outer one gets the swipes and the inner one the long presses and double taps.
 * - Moving the pointer ends a long press, also when it leaves the host.
 * - There is no gesture while something is dragged (`DragStateService.isDragging`), nor with two fingers.
 * - A swipe is never a click too: what it started on, such as a button, gets none.
 * - An element with the `data-no-swipe` attribute keeps its drags: one that starts in it is never a swipe. For a control
 *   that is dragged, such as a slider.
 *
 * @example
 * <div kipGestures mode="press" (press)="openMenu($event)" (doubletap)="openOptions()"></div>
 */
@Directive({
  selector: '[kipGestures]',
  host: {
    // The browser must not select text or show its own long press menu, nor scroll unless the host lets it.
    style: 'user-select: none; -webkit-user-select: none; -webkit-touch-callout: none',
    '[style.touch-action]': 'scrollable() ? "pan-y" : "none"',
    '(contextmenu)': '$event.preventDefault()'
  }
})
export class GestureDirective {
  /**
   * The gestures to recognize:
   * - `horizontal`: horizontal swipes.
   * - `dashboard`: vertical swipes, long press and double tap.
   * - `press`: long press and double tap.
   * - `all`: all of them.
   */
  readonly mode = input<keyof typeof MODE_LANES>('all');
  /** Recognizes swipes, in the modes that have them. Off, the host leaves them to the hosts inside it. */
  readonly enableSwipes = input(true);
  /** Recognizes long presses, in the modes that have them. */
  readonly enablePress = input(true);
  /** Recognizes double taps, in the modes that have them. */
  readonly enableDoubleTap = input(true);
  /** Duration (ms) of a long press with a finger. */
  readonly longPressMs = input(500);
  /**
   * Lets a finger scroll the page up and down from the host: for a host in a list that scrolls. A scroll ends a long
   * press, and the host gets no vertical swipe.
   */
  readonly scrollable = input(false, { transform: booleanAttribute });
  /** CSS selector of the parts of the host that take no long press or double tap. */
  readonly ignorePressIn = input<string>();

  readonly swipeleft = output<void>();
  readonly swiperight = output<void>();
  readonly swipeup = output<void>();
  readonly swipedown = output<void>();
  /** Long press, while the pointer is still down. Gives the place of the press. */
  readonly press = output<GesturePoint>();
  readonly doubletap = output<void>();

  private readonly drag = inject(DragStateService);
  private gesture: Gesture | null = null;
  private lastTap: { point: GesturePoint; at: number } | null = null;
  /** True from a double tap with a finger or a pen until the next pointerdown. */
  private doubleTapped = false;

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const listeners = new AbortController();
    const { signal } = listeners;
    // Not in the host metadata: each touch would start a change detection.
    // Capture: a widget that stops the event does not stop the swipe.
    host.addEventListener('pointerdown', this.onPointerDown, { capture: true, passive: false, signal });
    host.addEventListener('dblclick', this.onDoubleClick, { signal });
    inject(DestroyRef).onDestroy(() => {
      listeners.abort();
      this.endGesture();
    });
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    this.endGesture();
    this.doubleTapped = false;
    if (!event.isPrimary || event.button !== 0) return;

    const owners = this.claimLanes(event);
    if (!owners) return;

    const point = { x: event.clientX, y: event.clientY };
    const now = performance.now();
    const limits = this.limitsFor(event.pointerType);
    const { lastTap } = this;
    const gesture: Gesture = {
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      limits,
      owners,
      start: point,
      last: point,
      startedAt: now,
      axis: null,
      isSecondTap: !!lastTap && this.enableDoubleTap()
        && now - lastTap.at <= limits.doubleTapInterval && distance(point, lastTap.point) <= limits.tapSlop,
      listeners: new AbortController()
    };
    this.gesture = gesture;

    if (owners.press === this && this.enablePress() && !gesture.isSecondTap) {
      if (event.pointerType !== 'mouse') event.preventDefault(); // no mouse events after the touch
      gesture.pressTimer = setTimeout(() => this.onPressTimeout(gesture), limits.pressDuration);
    }

    // On the window: the pointer can leave the host before its first move, and a drag can take the host away.
    const { signal } = gesture.listeners;
    const options = { capture: true, signal };
    window.addEventListener('pointermove', this.onPointerMove, options);
    window.addEventListener('pointerup', this.onPointerUp, options);
    window.addEventListener('pointercancel', this.onPointerCancel, options);
    window.addEventListener('pointerdown', () => this.endGesture(), options); // a second finger
    window.addEventListener('blur', () => this.endGesture(), { signal }); // no capture: only the window's own blur
  };

  /**
   * Takes the lanes of the mode that are free. The pointerdown goes from the outer host to the inner one: the first
   * keeps a swipe, the last gets the presses.
   *
   * @returns The owners of all lanes, or `null` when this host has none.
   */
  private claimLanes(event: PointerEvent): Gesture['owners'] | null {
    const owners = laneOwners.get(event) ?? {};
    laneOwners.set(event, owners);
    const takesSwipes = this.enableSwipes() && !(event.target as Element).closest('[data-no-swipe]');
    const takesPresses = (this.enablePress() || this.enableDoubleTap()) && !this.isPressIgnored(event);

    for (const lane of MODE_LANES[this.mode()]) {
      if (lane === 'press') {
        if (takesPresses) owners.press = this;
      } else if (takesSwipes) {
        owners[lane] ??= this;
      }
    }
    return Object.values(owners).includes(this) ? owners : null;
  }

  private isPressIgnored(event: Event): boolean {
    const ignored = this.ignorePressIn();
    return !!ignored && !!(event.target as Element).closest(ignored);
  }

  private limitsFor(pointerType: string): Limits {
    if (pointerType === 'touch') return { ...TOUCH_LIMITS, pressDuration: this.longPressMs() };
    return pointerType === 'pen' ? PEN_LIMITS : MOUSE_LIMITS;
  }

  private readonly onPointerMove = (event: PointerEvent): void => {
    const { gesture } = this;
    if (!gesture || event.pointerId !== gesture.pointerId) return;

    gesture.last = { x: event.clientX, y: event.clientY };
    const moved = distance(gesture.last, gesture.start);
    if (moved > gesture.limits.pressSlop) clearTimeout(gesture.pressTimer);
    if (moved >= AXIS_LOCK_DISTANCE) gesture.axis ??= this.axisOf(gesture);
  };

  private axisOf({ start, last }: Gesture): Lane {
    return Math.abs(last.x - start.x) >= Math.abs(last.y - start.y) ? 'horizontal' : 'vertical';
  }

  private onPressTimeout(gesture: Gesture): void {
    if (gesture.owners.press !== this) return; // an inner host has it
    this.endGesture();
    if (this.drag.isDragging()) return;

    this.press.emit(gesture.start);
    if (gesture.pointerType !== 'mouse') this.ignoreRelease();
  }

  private readonly onPointerUp = (event: PointerEvent): void => {
    const { gesture } = this;
    if (!gesture || event.pointerId !== gesture.pointerId) return;

    gesture.last = { x: event.clientX, y: event.clientY };
    this.endGesture();
    if (this.drag.isDragging()) {
      this.lastTap = null;
    } else if (this.recognizeSwipe(gesture)) {
      this.lastTap = null;
      this.ignoreClick();
    } else {
      this.recognizeTap(gesture);
    }
  };

  /** The browser or a control took the pointer: what was done until then can still be a swipe, but not a tap. */
  private readonly onPointerCancel = (event: PointerEvent): void => {
    const { gesture } = this;
    if (!gesture || event.pointerId !== gesture.pointerId) return;

    this.endGesture();
    this.lastTap = null;
    if (!this.drag.isDragging()) this.recognizeSwipe(gesture);
  };

  private recognizeSwipe(gesture: Gesture): boolean {
    const { start, last, limits, owners } = gesture;
    const axis = gesture.axis ?? this.axisOf(gesture);
    const moved = axis === 'horizontal' ? last.x - start.x : last.y - start.y;
    const isSwipe = owners[axis] === this && Math.abs(moved) >= limits.swipe.distance
      && performance.now() - gesture.startedAt <= limits.swipe.duration;
    if (!isSwipe) return false;

    if (axis === 'horizontal') {
      (moved > 0 ? this.swiperight : this.swipeleft).emit();
    } else {
      (moved > 0 ? this.swipedown : this.swipeup).emit();
    }
    return true;
  }

  /** Cancels the click that can follow the release, and no other: the browser often sends none, so the wait is short. */
  private ignoreClick(): void {
    const listeners = new AbortController();
    const options = { capture: true, signal: listeners.signal };
    window.addEventListener('click', event => {
      event.preventDefault();
      event.stopImmediatePropagation();
      listeners.abort();
    }, options);
    window.addEventListener('pointerdown', () => listeners.abort(), options);
    window.addEventListener('keydown', () => listeners.abort(), options);
    setTimeout(() => listeners.abort(), CLICK_WAIT_MS);
  }

  private recognizeTap(gesture: Gesture): void {
    const { start, last, limits, owners, startedAt } = gesture;
    const now = performance.now();
    const isTap = owners.press === this && distance(last, start) <= limits.tapSlop && now - startedAt < limits.pressDuration;
    const isDoubleTap = isTap && gesture.isSecondTap && gesture.pointerType !== 'mouse'
      && !!this.lastTap && now - this.lastTap.at <= limits.doubleTapInterval;

    this.lastTap = isTap && !isDoubleTap ? { point: last, at: now } : null;
    if (!isDoubleTap) return;
    this.doubleTapped = true;
    this.doubletap.emit();
    this.ignoreRelease();
  }

  /** The system decides how fast a double click is. It can also send one after a double tap, which then does not count. */
  private readonly onDoubleClick = (event: MouseEvent): void => {
    const lanes: readonly Lane[] = MODE_LANES[this.mode()];
    if (!this.enableDoubleTap() || !lanes.includes('press') || this.isPressIgnored(event) || takenDoubleClicks.has(event)) return;
    takenDoubleClicks.add(event);
    if (!this.doubleTapped) this.doubletap.emit();
  };

  /**
   * When the finger lifts, the browser still sends a click. If the gesture opened a dialog or a menu, that click lands
   * on the backdrop and closes it. Canceling the touchend cancels the click. Until then, the browser can also open its
   * own long press menu over it.
   */
  private ignoreRelease(): void {
    const listeners = new AbortController();
    const options = { capture: true, passive: false, signal: listeners.signal };
    window.addEventListener('contextmenu', event => event.preventDefault(), options);
    window.addEventListener('touchcancel', () => listeners.abort(), options);
    // No touchend comes from a pen on some systems, nor from an element that was removed under the finger.
    window.addEventListener('pointerdown', event => { if (event.isPrimary) listeners.abort(); }, options);
    window.addEventListener('touchend', event => {
      if (event.cancelable) event.preventDefault();
      listeners.abort();
    }, options);
  }

  private endGesture(): void {
    clearTimeout(this.gesture?.pressTimer);
    this.gesture?.listeners.abort();
    this.gesture = null;
  }
}
