import { describe, expect, it } from 'vitest';
import { angleLevel, performanceLevel, targetHeadings, turnToOtherTack } from './race-angles';
import { angleTurn, normalizeAngle } from '../../core/utils/angle.util';

describe('the angles of Racesteer', () => {
  // With a true wind from 0, by the compass: on starboard tack upwind the boat heads 318, and 42 after the tack.
  it.each([
    { name: 'upwind, starboard tack', heading: 318, target: 42, ahead: 0, other: 84, next: 42 },
    { name: 'upwind, port tack', heading: 42, target: 42, ahead: 0, other: -84, next: 318 },
    { name: 'too low, starboard tack', heading: 298, target: 42, ahead: 20, other: 104, next: 42 },
    { name: 'too low, port tack', heading: 62, target: 42, ahead: -20, other: -104, next: 318 },
    { name: 'too high, starboard tack', heading: 338, target: 42, ahead: -20, other: 64, next: 42 },
    { name: 'too high, port tack', heading: 22, target: 42, ahead: 20, other: -64, next: 318 },
    { name: 'downwind, starboard gybe', heading: 210, target: 150, ahead: 0, other: -60, next: 150 },
    { name: 'downwind, port gybe', heading: 150, target: 150, ahead: 0, other: 60, next: 210 },
    { name: 'too low downwind, starboard gybe', heading: 190, target: 150, ahead: 20, other: -40, next: 150 },
    { name: 'too high downwind, port gybe', heading: 130, target: 150, ahead: 20, other: 80, next: 210 }
  ])('$name: gives the heading of this tack and of the other one', ({ heading, target, ahead, other, next }) => {
    const wind = angleTurn(heading, 0);
    const onPort = wind < 0;
    const lines = targetHeadings(wind, target);

    expect(angleTurn(0, onPort ? lines.port : lines.starboard)).toBe(ahead);
    expect(angleTurn(0, onPort ? lines.starboard : lines.port)).toBe(other);
    expect(turnToOtherTack(wind, target)).toBe(other);
    expect(normalizeAngle(heading + turnToOtherTack(wind, target))).toBe(next);
  });

  it('takes the wind from 0 to 360, and a target on either side', () => {
    expect(turnToOtherTack(318, -42)).toBe(-84);
    expect(turnToOtherTack(318, 42)).toBe(-84);
    expect(targetHeadings(20, -42)).toEqual(targetHeadings(20, 42));
  });

  it('spreads the colour of a performance over the last 20 % before the target', () => {
    expect([0.5, 0.8, 1, 1.1].map(performanceLevel)).toEqual([0, 0, 1, 1]);
    expect(performanceLevel(0.9)).toBeCloseTo(0.5);
  });

  it('is at its best with the wind on the target angle, and falls on either side', () => {
    expect([0, 10, -10, 20, -48].map(angleLevel)).toEqual([1, 0.5, 0.5, 0, 0]);
  });
});
