import { interpolateAngle, normalizeAngle } from '../../core/utils/angle.util';
import { stopTween, tweenTo } from '../../core/utils/widget-tween.util';
import { rotate } from './dial-geometry';

const TWEEN = 'turn';

/**
 * A part of an SVG dial that turns about a centre: its card, or a marker. It goes to each new angle by the
 * shortest way, in whole degrees. The first angle, or the first after none, is drawn at once, not swept in.
 *
 * The template does not bind the `transform` of the element. Call `stop()` when the component goes.
 *
 * @example
 * private readonly wind = new TurningElement(() => this.windMarker().nativeElement, [500, 500], 900);
 * // in an effect
 * this.wind.turnTo(this.windAngle());
 */
export class TurningElement {
  /** The angle drawn now, and the one it goes to; null without one. */
  private shown: number | null = null;
  private target: number | null = null;

  /**
   * @param element Gives the element, once the view is there.
   * @param centre The point it turns about, in the units of the drawing.
   * @param durationMs The time a move takes.
   */
  constructor(private readonly element: () => Element, private readonly centre: readonly [number, number], private readonly durationMs: number) {}

  /** Whether it has an angle. */
  public get isPlaced(): boolean {
    return this.target !== null;
  }

  /**
   * Turns it to an angle. Without one, it stops.
   *
   * @param angle In degrees, clockwise from the top of the drawing; null or NaN for none.
   */
  public turnTo(angle: number | null): void {
    if (angle === null || !Number.isFinite(angle)) {
      this.stop();
      return;
    }
    const target = normalizeAngle(Math.round(angle));
    if (target === this.target) return;
    this.target = target;
    const element = this.element();
    tweenTo(element, TWEEN, this.shown, target, this.durationMs, interpolateAngle, drawn => {
      this.shown = drawn;
      rotate(element, drawn, ...this.centre);
    });
  }

  /** Puts it back upright, at once. */
  public reset(): void {
    this.stop();
    rotate(this.element(), 0, ...this.centre);
  }

  /** Stops it where it is. The next angle is drawn at once. */
  public stop(): void {
    stopTween(this.element(), TWEEN);
    this.shown = null;
    this.target = null;
  }
}
