import { Component, computed, inject, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { KipResizeObserverDirective } from '../../../core/directives/kip-resize-observer.directive';
import { DEGREE_SCALE, FIT_FONT_WEIGHT, FIT_LINE_HEIGHT, fitBestTextLayout, fontsVersion, measureTextLines, textWidthEm, unitWidthEm } from '../../../core/utils/widget-text.util';

/**
 * A reading shown as large as its box allows, on one or more centred lines: the shared text
 * layout of the single-reading HTML widgets (Numeric, Position, Date / Time, Text, Label). The
 * widget places the element (e.g. under its title) and gives the possible line arrangements;
 * the largest is shown, its glyphs reaching the box's sides, or its top and bottom.
 *
 * @example
 * <widget-fit-text [candidates]="[[text], [date, time]]" />
 * <widget-fit-text [candidates]="[['12.3']]" unit="kn" [color]="valueColor()" />
 */
@Component({
  selector: 'widget-fit-text',
  templateUrl: './widget-fit-text.component.html',
  styleUrl: './widget-fit-text.component.scss',
  hostDirectives: [KipResizeObserverDirective],
  host: { '[class.ellipsis]': 'ellipsis()' }
})
export class WidgetFitTextComponent {
  /** Line arrangements of the reading, in order of preference (fewer lines first). */
  public readonly candidates = input.required<string[][]>();
  /** Colour of the reading; without it, the colour of the widget, inherited from widget-layout. */
  public readonly color = input<string>();
  /**
   * Cut a line that still overflows the box with an ellipsis (…), a safety net for free text:
   * the fitted size already makes the lines fit, so it changes neither the size nor the place
   * (see maxWidth).
   */
  public readonly ellipsis = input(false);

  /** Unit symbol after the reading, in the shared symbol style (.kip-unit, .kip-degree); empty for none. */
  public readonly unit = input('');
  /** Draw the degree signs in the text as unit symbols (.kip-degree): smaller, raised and dimmed. */
  public readonly degreeSymbols = input(false);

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
    const symbols = { degreeScale: this.degreeSymbols() ? DEGREE_SCALE : 1, unit: this.unit() };
    return this.candidates().map(lines => measureTextLines(lines, FIT_FONT_WEIGHT, symbols));
  });

  protected readonly layout = computed(() => {
    const { width, height } = this.boxSize();
    return fitBestTextLayout(this.measures(), width, height);
  });

  /** A line's text between its degree signs. */
  protected degreeParts(text: string): string[] {
    return text.split('°');
  }

  /**
   * Widest text box (px) before the ellipsis cuts a line, when on: the box width, or a fitted
   * line's own width when wider (the fitted glyphs reach the box sides, and a line's text box
   * adds the side bearings of its first and last glyphs), plus 1 px for rounding. So only a line
   * wider than its measure, e.g. a font not yet loaded, is cut.
   */
  protected readonly maxWidth = computed(() => {
    if (!this.ellipsis()) return null;
    const { lines, size } = this.layout();
    return Math.max(this.boxSize().width, ...lines.map(line => (textWidthEm(line.text, FIT_FONT_WEIGHT) + unitWidthEm(this.unit())) * size)) + 1;
  });
}
