import { Component, computed, inject, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { KipResizeObserverDirective } from '../../directives/kip-resize-observer.directive';
import { FIT_FONT_WEIGHT, FIT_LINE_HEIGHT, fitBestTextLayout, fontsVersion, measureTextLines } from '../../utils/widget-text.util';

/**
 * A reading shown as large as its box allows, on one or more centred lines: the shared text
 * layout of the single-reading HTML widgets (Numeric, Position, Date / Time, Text, Label). The
 * widget places the element (e.g. under its title) and gives the possible line arrangements;
 * the largest is shown, its glyphs reaching the box's sides, or its top and bottom.
 *
 * @example
 * <widget-fit-text [candidates]="[[text], [date, time]]" [color]="valueColor()" />
 */
@Component({
  selector: 'widget-fit-text',
  templateUrl: './widget-fit-text.component.html',
  styleUrl: './widget-fit-text.component.scss',
  hostDirectives: [KipResizeObserverDirective]
})
export class WidgetFitTextComponent {
  /** Line arrangements of the reading, in order of preference (fewer lines first). */
  public readonly candidates = input.required<string[][]>();
  public readonly color = input.required<string>();

  protected readonly lineHeight = FIT_LINE_HEIGHT;
  protected readonly fontWeight = FIT_FONT_WEIGHT;
  private readonly boxSize = toSignal(inject(KipResizeObserverDirective, { self: true }).kipResize.pipe(
    map(({ width, height }) => ({ width, height }))
  ), {
    initialValue: { width: 0, height: 0 },
    equal: (a, b) => a.width === b.width && a.height === b.height
  });
  /** Text measures (em): only when the text or the fonts change, not on each resize. */
  private readonly measures = computed(() => {
    fontsVersion();
    return this.candidates().map(lines => measureTextLines(lines, FIT_FONT_WEIGHT));
  });

  protected readonly layout = computed(() => {
    const { width, height } = this.boxSize();
    return fitBestTextLayout(this.measures(), width, height);
  });
}
