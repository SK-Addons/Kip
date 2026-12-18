import { DestroyRef, Directive, ElementRef, inject, input, signal } from '@angular/core';
import { swipeLimitsFor } from '../../core/directives/gesture.directive';
import { blockBrowserSwipes } from '../../core/utils/browser-swipes.util';
import { DashboardService } from '../../core/services/dashboard.service';
import { ShortcutsService } from '../../core/services/shortcuts.service';
import { SidebarsService } from '../../core/services/sidebars.service';

type Direction = 'left' | 'right' | 'up' | 'down';

interface Point {
  x: number;
  y: number;
}

/**
 * How close to a side of the page a swipe starts, in pixels. As on phones, only the edges are KIP's: in the middle, a
 * quick drag of a map and a swipe are the same movement. The width of a thumb: the smallest touch target of Material
 * (48 dp) and of Apple (44 pt). Fixed, whatever the page shows at its edges.
 */
const EDGE_WIDTH = 48;

/** Movement that tells the direction of a finger, in pixels. */
const DIRECTION_DISTANCE = 6;

/** What the user drags in to select text or to set a value. */
const DRAGGED_FIELDS = 'input, textarea, [contenteditable], [role=slider]';

/** A pointer that is down in the page. */
interface Gesture {
  pointerId: number;
  pointerType: string;
  start: Point;
  startedAt: number;
}

function pointOf({ clientX, clientY }: MouseEvent | Touch): Point {
  return { x: clientX, y: clientY };
}

function directionOf(start: Point, end: Point): Direction {
  const x = end.x - start.x;
  const y = end.y - start.y;
  if (Math.abs(x) >= Math.abs(y)) return x > 0 ? 'right' : 'left';
  return y > 0 ? 'down' : 'up';
}

function isNearEdge({ x, y }: Point, page: Window): boolean {
  return Math.min(x, y, page.innerWidth - x, page.innerHeight - y) <= EDGE_WIDTH;
}

/** A movement from an edge, in any direction, with the limits of a swipe everywhere in KIP. */
function isSwipe({ start, startedAt, pointerType }: Gesture, end: Point, endedAt: number): boolean {
  const limits = swipeLimitsFor(pointerType);
  const distance = Math.max(Math.abs(end.x - start.x), Math.abs(end.y - start.y));
  return distance >= limits.distance && endedAt - startedAt <= limits.duration;
}

/**
 * Keeps the swipes and the keyboard shortcuts of KIP working over a page in an iframe, whether the page has the focus
 * or not. All other input is for the page: taps, drags, zoom, scroll and text.
 *
 * - A swipe starts at an edge of the page, as the system gestures of phones do, and goes in any direction. The rest
 *   of the page is the page's: a movement that starts there is never a swipe.
 * - It only works for a page with the same origin as KIP, such as the webapps of the Signal K server. The browser
 *   keeps KIP out of the others: see `isOutOfReach`.
 *
 * @example
 * <iframe kipEmbeddedPage [swipes]="!swipeDisabled()" [src]="url"></iframe>
 */
@Directive({
  selector: 'iframe[kipEmbeddedPage]',
  host: { '(load)': 'listen()' }
})
export class EmbeddedPageDirective {
  /** Recognizes swipes. The keyboard shortcuts work in any case. */
  readonly swipes = input(true);

  private readonly outOfReach = signal(false);
  /** The page in the iframe has another origin than KIP, or did not load: no swipes and no shortcuts over it. */
  readonly isOutOfReach = this.outOfReach.asReadonly();

  private readonly iframe = inject<ElementRef<HTMLIFrameElement>>(ElementRef).nativeElement;
  private readonly shortcuts = inject(ShortcutsService);
  private readonly sidebars = inject(SidebarsService);
  private readonly dashboard = inject(DashboardService);
  private readonly actions: Record<Direction, () => void> = {
    left: () => this.sidebars.toggleActions(),
    right: () => this.sidebars.toggleNotifications(),
    up: () => this.dashboard.navigateToPreviousDashboard(),
    down: () => this.dashboard.navigateToNextDashboard()
  };
  private listeners?: AbortController;
  private gesture: Gesture | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.listeners?.abort());
  }

  /** Each load brings a new page, which can have another origin than the one before. */
  protected listen(): void {
    this.listeners?.abort();
    this.gesture = null;

    const page = this.iframe.contentDocument ? this.iframe.contentWindow : null;
    this.outOfReach.set(!page);
    if (!page) {
      // Only the origin: the rest of the address can hold a login token.
      const { origin } = new URL(this.iframe.src, window.location.href);
      console.warn(`[Embedded Page] No KIP swipes or keyboard shortcuts over a page of ${origin}: it has another origin than KIP, or did not load.`);
      return;
    }

    this.listeners = new AbortController();
    // Capture: before the page, which can stop the events.
    const options = { capture: true, signal: this.listeners.signal };
    page.addEventListener('keydown', this.onKeydown, options);
    page.addEventListener('pointerdown', event => this.onPointerDown(event, page), options);
    page.addEventListener('pointerup', event => this.onPointerUp(event), options);
    // The browser took the pointer to scroll: the movement is for the page.
    page.addEventListener('pointercancel', () => this.gesture = null, options);
    page.addEventListener('touchmove', event => this.onTouchMove(event), { ...options, passive: false });
    // The touches over the page never reach KIP's window, where the browser's swipes are kept from acting.
    this.listeners.signal.addEventListener('abort', blockBrowserSwipes(page, this.iframe));
  }

  private readonly onKeydown = (event: KeyboardEvent): void => {
    if (!this.shortcuts.handle(event)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };

  private onPointerDown(event: PointerEvent, page: Window): void {
    this.gesture = null; // also for a second finger
    const start = pointOf(event);
    const isInField = !!(event.target as Partial<Element> | null)?.closest?.(DRAGGED_FIELDS);
    if (!this.swipes() || !event.isPrimary || event.button !== 0 || isInField || !isNearEdge(start, page)) return;
    this.gesture = { pointerId: event.pointerId, pointerType: event.pointerType, start, startedAt: event.timeStamp };
  }

  /**
   * The browser takes the finger to scroll, also when there is nothing to scroll, or to go back in its history. It then
   * cancels the pointer. Keep it from that: a movement from an edge is KIP's.
   */
  private onTouchMove(event: TouchEvent): void {
    if (!this.gesture || event.touches.length !== 1 || !event.cancelable) return;
    const { start } = this.gesture;
    const point = pointOf(event.touches[0]);
    if (Math.max(Math.abs(point.x - start.x), Math.abs(point.y - start.y)) >= DIRECTION_DISTANCE) event.preventDefault();
  }

  private onPointerUp(event: PointerEvent): void {
    const { gesture } = this;
    if (event.pointerId !== gesture?.pointerId) return;
    this.gesture = null;

    const end = pointOf(event);
    if (isSwipe(gesture, end, event.timeStamp)) this.actions[directionOf(gesture.start, end)]();
  }
}
