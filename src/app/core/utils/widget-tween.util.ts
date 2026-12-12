/**
 * Widget Tween Utilities
 * -------------------------------------------------------------
 * Animation helpers for SVG and HTML widgets, built on d3-transition. The
 * render callback writes the animated attribute or transform straight to the
 * DOM each frame, so Angular change detection doesn't run during an animation.
 * Those attributes must not also be bound in the component template.
 *
 * Starting a tween with the same name on the same element interrupts the
 * previous one (d3-transition behaviour), so a new value can arrive mid-move.
 *
 * Frames are drawn at most WIDGET_TWEEN_MAX_FPS times per second: the browser
 * calls animations at the screen rate (60 Hz or more), which a gauge needle
 * doesn't need. Skipped frames cost no script, layout or paint.
 */
import { select } from 'd3-selection';
import 'd3-transition';
import { easeLinear } from 'd3-ease';
import { interpolateNumber } from 'd3-interpolate';

/** Highest animation frame rate for widgets. 30 looks smooth for gauges; raise it for smoother motion. */
export const WIDGET_TWEEN_MAX_FPS = 30;
// A few ms of slack so frame timing jitter doesn't skip one frame too many (30 fps dropping to 20).
const MIN_FRAME_MS = 1000 / WIDGET_TWEEN_MAX_FPS - 4;

/** Normalizes an angle in degrees to 0-360. */
export function normalizeAngle(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

/** Signed shortest turn in degrees from one angle to another, -180 to 180 (350° -> 10° is +20). */
export function angleTurn(from: number, to: number): number {
  return ((to - from + 540) % 360) - 180;
}

/** Interpolates two angles in degrees the short way round (350° -> 10° turns +20°). Results stay in 0-360. */
export function interpolateAngle(from: number, to: number): (t: number) => number {
  const delta = angleTurn(from, to);
  return t => normalizeAngle(from + delta * t);
}

/** Interpolates two numbers. */
export function interpolateValue(from: number, to: number): (t: number) => number {
  return interpolateNumber(from, to);
}

/**
 * Animates a value on an element, calling `render` with the interpolated value on each frame.
 * A duration of 0 or less interrupts any running tween of that name and renders the end value at once.
 *
 * @param element Element that owns the tween (any element of the widget).
 * @param name Tween name. A new tween with the same name on the same element replaces the running one.
 * @param interpolate Value at t (0 to 1), e.g. from interpolateAngle() or interpolateValue().
 * @param durationMs Animation length in milliseconds.
 * @param render Writes the value to the DOM.
 * @param ease Easing function, linear by default to follow continuous data smoothly.
 */
export function tweenValue(
  element: Element,
  name: string,
  interpolate: (t: number) => number,
  durationMs: number,
  render: (value: number) => void,
  ease: (t: number) => number = easeLinear
): void {
  const selection = select(element);
  if (durationMs <= 0) {
    selection.interrupt(name);
    render(interpolate(1));
    return;
  }
  let lastFrame = -Infinity;
  selection.transition(name)
    .duration(durationMs)
    .ease(ease)
    .tween(name, () => t => {
      // Skip frames above the frame rate cap; always draw the end value.
      const now = performance.now();
      if (t < 1 && now - lastFrame < MIN_FRAME_MS) return;
      lastFrame = now;
      render(interpolate(t));
    });
}

/**
 * Moves a drawn value to `to`: animated from `from`, or drawn at once when nothing is drawn yet
 * (`from` is null, so a gauge doesn't sweep in on load) or the value is unchanged.
 */
export function tweenTo(
  element: Element,
  name: string,
  from: number | null,
  to: number,
  durationMs: number,
  interpolate: (from: number, to: number) => (t: number) => number,
  render: (value: number) => void
): void {
  const animate = from != null && from !== to;
  tweenValue(element, name, animate ? interpolate(from, to) : () => to, animate ? durationMs : 0, render);
}

/** Animation length for a gauge fed every `sampleTime` ms: a bit shorter, so each move ends before the next value. */
export function gaugeTweenMs(sampleTime: number | undefined, slackMs = 25): number {
  return Math.max(0, (sampleTime ?? 500) - slackMs);
}

/** Stops a running tween, e.g. when the widget is destroyed. */
export function stopTween(element: Element, name: string): void {
  select(element).interrupt(name);
}
