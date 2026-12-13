/**
 * Fits a text into a width on an SVG drawing: the font shrinks until the text fits,
 * down to `minSize`, then the text is cut with an ellipsis. Sizes and widths are in
 * the drawing's user units (viewBox), so the result doesn't depend on the widget size
 * and only needs refitting when the text changes.
 *
 * The element's text content is set here; don't also bind it in the template.
 *
 * @param el Text element to fill.
 * @param text Full text.
 * @param maxWidth Width available, in user units.
 * @param maxSize Font size used when the text fits.
 * @param minSize Smallest font size before the text is cut.
 */
export function fitSvgText(el: SVGTextElement, text: string, maxWidth: number, maxSize: number, minSize: number): void {
  el.textContent = text;
  el.style.fontSize = `${maxSize}px`;
  if (typeof el.getComputedTextLength !== 'function') return;

  const width = el.getComputedTextLength();
  if (width <= maxWidth) return;

  const size = Math.max(minSize, Math.floor(maxSize * maxWidth / width));
  el.style.fontSize = `${size}px`;
  if (el.getComputedTextLength() <= maxWidth) return;

  // Still too wide at the smallest size: keep as many characters as fit, then '…'.
  let keep = text.length - 1;
  while (keep > 0) {
    el.textContent = text.slice(0, keep).trimEnd() + '…';
    if (el.getComputedTextLength() <= maxWidth) return;
    keep--;
  }
  el.textContent = '…';
}

/**
 * Lays out an SVG value with its unit: the digits stay centred on `centerX` and shrink to fit
 * `maxWidth` with the unit, which follows them on the right.
 *
 * With tabular digits, a new value with the same digit pattern ('12.3' -> '45.6') has the same
 * width, so only its text changes and nothing is measured: most updates cost no layout.
 * Set the value and unit element texts here or in the template, not both: the value is set here.
 */
export class SvgValueLayout {
  private lastKey = '';

  constructor(private readonly opts: { centerX: number; maxWidth: number; minSize: number; gap: number }) {}

  public place(valueEl: SVGTextElement, unitEl: SVGTextElement, text: string, unit: string, size: number): void {
    const key = `${text.replace(/\d/g, '0')}|${unit}|${size}`;
    if (key === this.lastKey) {
      valueEl.textContent = text;
      return;
    }
    const { centerX, maxWidth, minSize, gap } = this.opts;
    const measurable = typeof unitEl.getComputedTextLength === 'function';
    const unitWidth = measurable && unit ? unitEl.getComputedTextLength() + gap : 0;
    fitSvgText(valueEl, text, maxWidth - unitWidth, size, minSize);
    const width = measurable ? valueEl.getComputedTextLength() : 0;
    unitEl.setAttribute('x', (centerX + width / 2 + gap).toFixed(2));
    // Remeasure next time if the value was cut or not measured (hidden widget, fonts loading).
    this.lastKey = width > 0 && valueEl.textContent === text ? key : '';
  }
}

let measureCtx: CanvasRenderingContext2D | null | undefined;
let measureFont = '';
/** Widths by digit pattern: Roboto digits all have the same width, so '12.3' and '45.6' measure alike. */
const widthCache = new Map<string, number>();
const WIDTH_CACHE_MAX = 500;

/**
 * Width of a text in em for the app font (Roboto), measured once with a canvas.
 * HTML widgets size text to fit a box with it: font-size = min(maxHeight, maxWidth / em),
 * the same rule as CanvasService.calculateOptimalFontSize. Falls back to an estimate
 * (tabular digits 0.56em) where canvas text measuring isn't available, as in unit tests.
 *
 * @param text Text to measure.
 * @param fontWeight CSS font weight, e.g. 'normal' or 'bold'.
 */
export function textWidthEm(text: string, fontWeight = 'normal'): number {
  if (!text) return 0;
  if (measureCtx === undefined) {
    try {
      measureCtx = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
    } catch {
      measureCtx = null;
    }
  }
  if (measureCtx) {
    // Only cache once the web font is in; until then the canvas measures a fallback font.
    const cacheable = typeof document !== 'undefined' && document.fonts?.status === 'loaded';
    const key = `${fontWeight}|${text.replace(/\d/g, '0')}`;
    const cached = cacheable ? widthCache.get(key) : undefined;
    if (cached !== undefined) return cached;
    const font = `${fontWeight} 100px Roboto`;
    if (font !== measureFont) {
      measureCtx.font = font;
      measureFont = font;
    }
    const width = measureCtx.measureText(text).width;
    if (width > 0) {
      if (cacheable) {
        if (widthCache.size >= WIDTH_CACHE_MAX) widthCache.clear();
        widthCache.set(key, width / 100);
      }
      return width / 100;
    }
  }
  return [...text].reduce((w, ch) => w + (/\d/.test(ch) ? 0.56 : /[.,: ]/.test(ch) ? 0.26 : 0.6), 0);
}

/**
 * Width in em of a reading as shown, with every digit measured as 8 ('12.3' -> '88.8'): Roboto
 * digits share one width, so the size only changes with the digit pattern, not with each value.
 *
 * @param text Reading text, e.g. '-4:05' or '12.3'.
 * @param fontWeight CSS font weight, e.g. 'normal' or 'bold'.
 */
export function readingWidthEm(text: string, fontWeight = 'normal'): number {
  return textWidthEm(text.replace(/\d/g, '8'), fontWeight);
}

/** Line height, in em, of the HTML text widgets that fit lines to a box (their CSS line-height). */
export const FIT_LINE_HEIGHT = 1.15;

/**
 * Largest font size (px) for `lineCount` lines, the widest `lineEm` em wide, in a box: the lines
 * fill the height at FIT_LINE_HEIGHT, or the widest line fills the width.
 */
export function fitSize(lineCount: number, lineEm: number, width: number, height: number): number {
  return Math.min(height / (lineCount * FIT_LINE_HEIGHT), width / lineEm);
}

/**
 * Largest font size (px) at which the given lines fit a box: see fitSize. The lines are measured
 * with textWidthEm; `widthMargin` widens them (e.g. 1.02 keeps a 2% margin on the width).
 *
 * @param lines Lines as shown, one per row.
 * @param width Box width in px.
 * @param height Box height in px.
 * @param fontWeight CSS font weight of the text.
 * @param widthMargin Factor applied to the widest line's width.
 */
export function fitLines(lines: string[], width: number, height: number, fontWeight = 'normal', widthMargin = 1): number {
  const lineEm = Math.max(...lines.map(line => textWidthEm(line, fontWeight))) * widthMargin;
  return fitSize(lines.length, lineEm, width, height);
}

/**
 * The standard padding inside a widget tile, in px: the --kip-widget-card-padding token
 * (styles.scss), for widgets that lay out their readouts in code. 10 px where CSS isn't available.
 */
export function widgetCardPadding(): number {
  if (typeof document === 'undefined' || typeof getComputedStyle !== 'function') return 10;
  const value = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--kip-widget-card-padding'));
  return Number.isFinite(value) ? value : 10;
}
