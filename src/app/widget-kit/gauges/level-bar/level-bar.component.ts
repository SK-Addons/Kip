import { Component, input } from '@angular/core';
import type { Reading } from '../../../core/widget/widget-reading';
import type { ElectricalBand } from '../../devices/electrical-format';
import { StaleReadingDirective } from '../../stale/stale-reading.directive';

/**
 * A thin horizontal bar that a reading fills, with its zones on the track: for the rows and cards of devices. The
 * same inputs as `<arc-gauge>`; `barFill()` works them out. It masks itself while its reading is stale. For a large
 * gauge with a scale, see `<bar-gauge>`.
 *
 * Its height is in em: the widget can set another one on the element.
 *
 * @example
 * <level-bar [reading]="v.current" [pct]="v.pct" [color]="v.color" [bands]="v.bands" />
 */
@Component({
  selector: 'level-bar',
  templateUrl: './level-bar.component.html',
  styleUrl: './level-bar.component.scss',
  hostDirectives: [{ directive: StaleReadingDirective, inputs: ['kipStale: reading'] }]
})
export class LevelBarComponent {
  /** What the bar shows, for its stale mask. */
  public readonly reading = input.required<Reading<unknown>>();
  /** How full it is, from 0 to 100. */
  public readonly pct = input.required<number>();
  /** Colour of the filled part. */
  public readonly color = input('var(--kip-contrast-color)');
  /** The zones (`zoneBands()`), in percent of the bar. */
  public readonly bands = input<readonly ElectricalBand[]>([]);
}
