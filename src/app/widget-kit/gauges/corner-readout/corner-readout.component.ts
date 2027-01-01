import { Component, computed, input } from '@angular/core';
import { paletteColorVar } from '../../../core/theme/theme-colors.util';
import type { Reading } from '../../runtime/widget-reading';
import { StaleGroupDirective } from '../../stale/stale-group.directive';
import { WidgetValueComponent } from '../../layout/value/value.component';
import { cornerTextSizes, digitMask, type CornerSize } from '../corner-readout';

const DECIMALS = 1;

/** A corner of the tile. */
export type CornerPlace = 'topLeft' | 'topRight' | 'bottomLeft' | 'bottomRight';

/**
 * A reading in a corner of a tile, around a round dial: a short label over the value and its unit, in the colour of
 * its zone. The label keeps its size and place whatever the value: only a value too long for the corner gets smaller.
 * The widget puts it in an element that covers the tile.
 *
 * @example
 * <corner-readout corner="topLeft" label="AWS" [reading]="speed()" [room]="cornerRoom()" color="orange" size="medium" />
 */
@Component({
  selector: 'corner-readout',
  templateUrl: './corner-readout.component.html',
  styleUrl: './corner-readout.component.scss',
  imports: [WidgetValueComponent],
  // One mask over the label and the value.
  hostDirectives: [StaleGroupDirective],
  host: {
    '[class]': 'corner()',
    '[style.font-size.px]': 'sizes().reference'
  }
})
export class CornerReadoutComponent {
  public readonly corner = input.required<CornerPlace>();
  public readonly label = input.required<string>();
  public readonly reading = input.required<Reading<number>>();
  /** Font size (px) of the largest usual value that fits in the corner: see `cornerReferenceEm()`. */
  public readonly room = input.required<number>();
  /** The share of the room to use, for the label and the value. */
  public readonly size = input<CornerSize>('large');
  /** Name of the colour of the label, such as the one of the marker that shows the same data on the dial. */
  public readonly color = input('contrast');
  /** The value does not take the colour of its zone. */
  public readonly ignoreZones = input(false);

  protected readonly decimals = DECIMALS;
  protected readonly labelColor = computed(() => paletteColorVar(this.color(), 'dim'));
  protected readonly shown = computed<Reading<number>>(() => this.ignoreZones() ? { ...this.reading(), state: null } : this.reading());
  /** Measured again only when the number of digits changes, not with each value. */
  private readonly mask = computed(() => digitMask(this.reading().value, DECIMALS));
  private readonly unit = computed(() => this.reading().unit);
  protected readonly sizes = computed(() => cornerTextSizes(this.room(), this.size(), this.mask(), this.unit()));
}
