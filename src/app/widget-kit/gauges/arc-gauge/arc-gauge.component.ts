import { Component, input } from '@angular/core';
import type { Reading } from '../../../core/widget/widget-reading';
import type { ElectricalBand } from '../../devices/electrical-format';
import { StaleReadingDirective } from '../../stale/stale-reading.directive';

/**
 * A 270° arc, open at the bottom, that a reading fills, with its zones as thin bands. What is between its tags
 * shows in its centre; there, `cqw` is a share of the arc's own width. It takes the room its flex column leaves.
 *
 * With `kipStaleGroup` on it, one mask covers the arc and its centre when both are stale.
 *
 * @example
 * <arc-gauge kipStaleGroup [reading]="v.current" [pct]="v.pct" [color]="v.color" [bands]="v.bands">
 *   <widget-value class="big" [reading]="v.current" />
 * </arc-gauge>
 */
@Component({
  selector: 'arc-gauge',
  templateUrl: './arc-gauge.component.html',
  styleUrl: './arc-gauge.component.scss',
  imports: [StaleReadingDirective]
})
export class ArcGaugeComponent {
  /** What the arc shows, for its stale mask. */
  public readonly reading = input.required<Reading<unknown>>();
  /** How full it is, from 0 to 100. */
  public readonly pct = input.required<number>();
  /** Colour of the filled part. */
  public readonly color = input('var(--kip-contrast-color)');
  /** The zones (`zoneBands()`), in percent of the arc. */
  public readonly bands = input<readonly ElectricalBand[]>([]);

  /** Measured as 100, so dash lengths are percentages. */
  protected readonly path = 'M 21.7 78.3 A 40 40 0 1 1 78.3 78.3';
}
