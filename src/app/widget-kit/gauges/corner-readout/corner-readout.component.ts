import { Component, computed, input } from '@angular/core';
import { paletteColorVar } from '../../../core/theme/theme-colors.util';
import type { Reading } from '../../runtime/widget-reading';
import { StaleGroupDirective } from '../../stale/stale-group.directive';
import { WidgetValueComponent } from '../../layout/value/value.component';
import { cornerTextSizes, digitMask, type CornerPlace, type CornerSize } from '../corner-readout';

/** A small line under the value: a label, and a reading without decimals. */
export interface CornerDetail {
  label: string;
  reading: Reading<number>;
}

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
  /** A colour for the value, as CSS, for one that has a meaning of its own; the colour of its zone goes before it. */
  public readonly valueColor = input<string | null>(null);
  public readonly decimals = input(1);
  /** The north of a bearing, such as `T`: small, after its degree sign. */
  public readonly reference = input('');
  /** The small line under the value: it takes `CORNER_DETAIL_EM` more of the height. */
  public readonly detail = input<CornerDetail | null>(null);
  /** Without a small line, keeps its place empty: two corners side by side then have their values on one line. */
  public readonly keepsDetailLine = input(false);

  protected readonly labelColor = computed(() => paletteColorVar(this.color(), 'dim'));
  protected readonly shown = computed(() => this.zoned(this.reading()));
  protected readonly shownDetail = computed(() => {
    const detail = this.detail();
    return detail && { label: detail.label, reading: this.zoned(detail.reading) };
  });
  /** Measured again only when the number of digits changes, not with each value. */
  private readonly mask = computed(() => digitMask(this.reading().value, this.decimals()));
  private readonly unit = computed(() => this.reading().unit);
  protected readonly sizes = computed(() => cornerTextSizes(this.room(), this.size(), this.mask(), this.unit()));

  /** A reading as it is, or without its zone when the corner ignores them. */
  private zoned(reading: Reading<number>): Reading<number> {
    return this.ignoreZones() ? { ...reading, state: null } : reading;
  }
}
