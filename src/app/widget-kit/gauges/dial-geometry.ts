import { arc } from 'd3-shape';

/**
 * Shared geometry for SVG dial widgets. All values are viewBox units on a
 * 300 x 300 canvas. Angles: 0 = 12 o'clock, increasing clockwise.
 */
export const DIAL_CX = 150;
export const DIAL_CY = 150;
export const R_BEZEL = 146;
export const R_FACE = 136;
export const R_TICK = 126;

/** Point at radius r and angle (degrees) around the dial centre, or around (cx, cy). */
export function polar(r: number, angle: number, cx = DIAL_CX, cy = DIAL_CY): [number, number] {
  const rad = angle * Math.PI / 180;
  return [cx + r * Math.sin(rad), cy - r * Math.cos(rad)];
}

const ringArcPath = arc();

/**
 * Filled ring segment between two angles (degrees, order-independent), drawn with d3-shape
 * around (0, 0): place it in a group translated to the dial centre. `cornerRadius` rounds the ends.
 */
export function ringArc(innerRadius: number, outerRadius: number, a0: number, a1: number, cornerRadius = 0): string {
  const start = Math.min(a0, a1) * Math.PI / 180;
  const end = Math.max(a0, a1) * Math.PI / 180;
  ringArcPath.cornerRadius(cornerRadius);
  return ringArcPath({ innerRadius, outerRadius, startAngle: start, endAngle: end }) ?? '';
}

/** One path of radial tick marks running inward from r, around the dial centre or around (cx, cy). */
export function ticks(r: number, length: number, angles: number[], cx = DIAL_CX, cy = DIAL_CY): string {
  return angles.map(a => {
    const [x0, y0] = polar(r, a, cx, cy);
    const [x1, y1] = polar(r - length, a, cx, cy);
    return `M${x0.toFixed(2)} ${y0.toFixed(2)}L${x1.toFixed(2)} ${y1.toFixed(2)}`;
  }).join('');
}

/** Isosceles triangle along `angle`: base centred at rBase (half-width w), apex at rTip. */
export function taper(rBase: number, halfWidth: number, rTip: number, angle: number): string {
  const [bx, by] = polar(rBase, angle);
  const [tx, ty] = polar(rTip, angle);
  const rad = angle * Math.PI / 180;
  const px = Math.cos(rad) * halfWidth;
  const py = Math.sin(rad) * halfWidth;
  return [[bx + px, by + py], [tx, ty], [bx - px, by - py]].map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ');
}

/** Numbers from start (inclusive) to end (exclusive) by step. */
export function range(start: number, end: number, step: number): number[] {
  const out: number[] = [];
  for (let v = start; v < end; v += step) out.push(v);
  return out;
}

/** Turns an SVG element by `angle` degrees about (cx, cy). */
export function rotate(element: Element, angle: number, cx: number, cy: number): void {
  element.setAttribute('transform', `rotate(${angle} ${cx} ${cy})`);
}
