import { signal } from '@angular/core';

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
 * Unit symbols after a value, in value font sizes: letters and % are small and on the baseline, a
 * gap apart; the degree sign is larger, its top level with the top of the digits. Same numbers as
 * the --kip-unit-* and --kip-degree-scale variables in styles.scss, which style them in HTML.
 */
export const UNIT_SCALE = 0.4;
export const UNIT_GAP = 0.12;
export const DEGREE_SCALE = 0.6;
/** Height of the digits (Roboto), in em. */
const DIGIT_HEIGHT_EM = 0.711;

/**
 * Width a unit symbol adds after a value, in value font sizes, its gap included: for the widgets
 * that size their text to fit a box.
 *
 * @param unit Unit symbol; empty for none.
 * @example const em = textWidthEm('12.3', 'bold') + unitWidthEm('kn');
 */
export function unitWidthEm(unit: string): number {
  if (!unit) return 0;
  return unit === '°' ? textWidthEm(unit, 'bold') * DEGREE_SCALE : UNIT_GAP + textWidthEm(unit) * UNIT_SCALE;
}

/**
 * Lays out an SVG value with its unit: the digits stay centred on `centerX`, the unit follows them
 * on the right, and both shrink together to fit `maxWidth`. The unit gets the shared symbol style
 * (.kip-unit or .kip-degree) and its size, gap and height from the value's size.
 *
 * With tabular digits, a new value with the same digit pattern ('12.3' -> '45.6') has the same
 * width, so only its text changes and nothing is measured: most updates cost no layout.
 * Set the value and unit element texts here or in the template, not both: the value is set here.
 * The unit element is a <text> with text-anchor: start, at the value's y.
 */
export class SvgValueLayout {
  private lastKey = '';

  /** `gap`: room between value and unit on top of the standard one, in user units (e.g. for an outline). */
  constructor(private readonly opts: { centerX: number; maxWidth: number; minSize: number; gap?: number }) {}

  public place(valueEl: SVGTextElement, unitEl: SVGTextElement, text: string, unit: string, size: number): void {
    const key = `${text.replace(/\d/g, '0')}|${unit}|${size}`;
    if (key === this.lastKey) {
      valueEl.textContent = text;
      return;
    }
    const { centerX, maxWidth, minSize, gap = 0 } = this.opts;
    const isDegree = unit === '°';
    const scale = isDegree ? DEGREE_SCALE : UNIT_SCALE;
    const gapEm = isDegree ? 0 : UNIT_GAP;
    unitEl.classList.toggle('kip-degree', isDegree);
    unitEl.classList.toggle('kip-unit', !isDegree);

    const measurable = typeof unitEl.getComputedTextLength === 'function';
    unitEl.style.fontSize = `${size * scale}px`;
    // What the unit takes at the full size; it shrinks with the value.
    const unitWidth = measurable && unit ? unitEl.getComputedTextLength() + gapEm * size + gap : 0;
    valueEl.textContent = text;
    valueEl.style.fontSize = `${size}px`;
    const fullWidth = measurable ? valueEl.getComputedTextLength() : 0;
    const shrink = Math.max(minSize / size, Math.min(1, maxWidth / ((fullWidth + unitWidth) || 1)));
    fitSvgText(valueEl, text, maxWidth - unitWidth * shrink, size, minSize);

    const valueSize = parseFloat(valueEl.style.fontSize) || size;
    const width = measurable ? valueEl.getComputedTextLength() : 0;
    unitEl.style.fontSize = `${valueSize * scale}px`;
    unitEl.setAttribute('x', (centerX + width / 2 + gapEm * valueSize + gap).toFixed(2));
    unitEl.setAttribute('dy', isDegree ? (-DIGIT_HEIGHT_EM * (1 - scale) * valueSize).toFixed(2) : '0');
    // Remeasure next time if the value was cut or not measured (hidden widget, fonts loading).
    this.lastKey = width > 0 && valueEl.textContent === text ? key : '';
  }
}

let measureCtx: CanvasRenderingContext2D | null | undefined;
let measureFont = '';
/** Widths by digit pattern: Roboto digits all have the same width, so '12.3' and '45.6' measure alike. */
const widthCache = new Map<string, number>();
/** Glyph extents, keyed so that readings with the same digit pattern share an entry. */
const inkCache = new Map<string, InkX | InkY | null>();
const CACHE_MAX = 500;

/**
 * Bumped each time web fonts finish loading: text measured before (with a fallback font) is
 * measured again by the layouts that read it, e.g. once bold Roboto is in.
 */
export const fontsVersion = signal(0);
if (typeof document !== 'undefined' && document.fonts) {
  const bump = () => fontsVersion.update(v => v + 1);
  document.fonts.ready.then(bump).catch(bump);
  document.fonts.addEventListener?.('loadingdone', bump);
}

/** The value for `key`, from `cache` once the web fonts are in (before, the canvas measures a fallback font). */
function cached<T>(cache: Map<string, T>, key: string, measure: () => T): T {
  const cacheable = typeof document !== 'undefined' && document.fonts?.status === 'loaded';
  if (cacheable && cache.has(key)) return cache.get(key) as T;
  const value = measure();
  if (cacheable) {
    if (cache.size >= CACHE_MAX) cache.clear();
    cache.set(key, value);
  }
  return value;
}

/** The shared canvas context for text measures, set to the app font at 100px; null where canvas isn't available. */
function measureContext(fontWeight: string): CanvasRenderingContext2D | null {
  if (measureCtx === undefined) {
    try {
      measureCtx = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
    } catch {
      measureCtx = null;
    }
  }
  if (!measureCtx) return null;
  const font = `${fontWeight} 100px Roboto`;
  if (font !== measureFont) {
    measureCtx.font = font;
    measureFont = font;
  }
  return measureCtx;
}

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
  return cached(widthCache, `${fontWeight}|${text.replace(/\d/g, '0')}`, () => {
    const width = measureContext(fontWeight)?.measureText(text).width ?? 0;
    return width > 0
      ? width / 100
      : [...text].reduce((w, ch) => w + (/\d/.test(ch) ? 0.56 : /[.,: ]/.test(ch) ? 0.26 : 0.6), 0);
  });
}

/**
 * A reading with every digit as 8 ('12.3' -> '88.8'): Roboto digits share one width and 8 is
 * the fullest, so a reading measured this way only changes size with its digit pattern.
 */
export function readingPattern(text: string): string {
  return text.replace(/\d/g, '8');
}

/**
 * Width in em of a reading as shown, with every digit measured as 8: the size only changes with
 * the digit pattern, not with each value.
 *
 * @param text Reading text, e.g. '-4:05' or '12.3'.
 * @param fontWeight CSS font weight, e.g. 'normal' or 'bold'.
 */
export function readingWidthEm(text: string, fontWeight = 'normal'): number {
  return textWidthEm(readingPattern(text), fontWeight);
}

/** Line height, in em, of the HTML text widgets that fit lines to a box (their CSS line-height). */
export const FIT_LINE_HEIGHT = 1.15;
/** Font weight of the readings fitted by widget-fit-text. */
export const FIT_FONT_WEIGHT = 'bold';

/**
 * The standard padding inside a widget tile, in px: the --kip-widget-card-padding token
 * (styles.scss), for widgets that lay out their readouts in code. 10 px where CSS isn't available.
 */
export function widgetCardPadding(): number {
  if (typeof document === 'undefined' || typeof getComputedStyle !== 'function') return 10;
  const value = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--kip-widget-card-padding'));
  return Number.isFinite(value) ? value : 10;
}

/** Horizontal glyph extent of a text, in em: its width, and the shift that centres it on the text box. */
interface InkX { width: number; shift: number }
/** Vertical glyph extent of a text and the font's, in em, from the baseline. */
interface InkY { ascent: number; descent: number; fontAscent: number; fontDescent: number }

/**
 * Horizontal glyph extent of a text (see InkX). A text box includes the glyphs' side bearings
 * (e.g. Roboto's '1' has a wide one on its left), so fitting the glyphs lets a text reach the
 * edges of its box. The extent only depends on the first and last glyphs and the digit pattern
 * (digits share one width), which key the cache. Null where canvas text measuring isn't available.
 */
function inkX(text: string, fontWeight: string): InkX | null {
  return cached(inkCache, `x|${fontWeight}|${text[0]}|${text.replace(/\d/g, '0')}|${text.at(-1)}`, () => {
    const m = measureContext(fontWeight)?.measureText(text);
    if (!m || !(m.width > 0) || typeof m.actualBoundingBoxRight !== 'number') return null;
    // With left-aligned text the glyphs span [-actualBoundingBoxLeft, actualBoundingBoxRight].
    const left = -m.actualBoundingBoxLeft;
    const right = m.actualBoundingBoxRight;
    return { width: (right - left) / 100, shift: (m.width - right - left) / 200 };
  }) as InkX | null;
}

/** Vertical glyph extent of a text (see InkX), null where canvas text measuring isn't available. */
function inkY(text: string, fontWeight: string): InkY | null {
  return cached(inkCache, `y|${fontWeight}|${text}`, () => {
    const m = measureContext(fontWeight)?.measureText(text);
    if (!m || typeof m.actualBoundingBoxAscent !== 'number' || !(m.fontBoundingBoxAscent > 0)) return null;
    return {
      ascent: m.actualBoundingBoxAscent / 100,
      descent: m.actualBoundingBoxDescent / 100,
      fontAscent: m.fontBoundingBoxAscent / 100,
      fontDescent: m.fontBoundingBoxDescent / 100
    };
  }) as InkY | null;
}

/**
 * Lines measured for fitting, in em (independent of the box): the widest line's glyphs, the
 * height of the block's glyphs, and the shifts that centre each line and the block.
 */
export interface TextLinesMeasure {
  lines: string[];
  width: number;
  height: number;
  shifts: number[];
  shiftY: number;
}

/** A line of fitted text: its text, and the horizontal shift (px) that centres its glyphs. */
export interface FitTextLine {
  text: string;
  shift: number;
}

/** Lines and font size (px) of a fitted text, and the vertical shift (px) that centres its glyphs. */
export interface FitTextLayout {
  lines: FitTextLine[];
  size: number;
  shiftY: number;
}

/**
 * Measures lines for fitTextLines. Widths and heights are measured on each line as a reading
 * (digits as 8) as well as shown, so the size doesn't jump with each new value, and the height
 * always includes an 8's, so short or lowercase texts ('--', 'ok') keep the size and place of
 * digits. The height runs from the top of the first line's glyphs to the bottom of the last's,
 * lines FIT_LINE_HEIGHT apart. Without canvas text measuring, the text widths and line boxes.
 *
 * @param lines Lines as shown, one per row.
 * @param fontWeight CSS font weight of the text.
 * @param symbols Unit symbols drawn smaller than the text: `degreeScale`, the size of the degree
 *   signs in the lines (see DEGREE_SCALE); `unit`, a symbol after the last line.
 */
export function measureTextLines(lines: string[], fontWeight = FIT_FONT_WEIGHT, symbols: { degreeScale?: number; unit?: string } = {}): TextLinesMeasure {
  const { degreeScale = 1, unit = '' } = symbols;
  const readings = lines.map(readingPattern);
  const x = lines.map(line => inkX(line, fontWeight));
  // Smaller degree signs take that much less of their line.
  const degreeCut = (line: string) => (line.split('°').length - 1) * (1 - degreeScale) * textWidthEm('°', fontWeight);
  const last = lines.length - 1;
  const width = Math.max(0, ...lines.map((line, i) => {
    // With a unit after it, the line's text box is centred, not its glyphs.
    if (unit && i === last) {
      return Math.max(textWidthEm(line, fontWeight), textWidthEm(readings[i], fontWeight)) - degreeCut(line) + unitWidthEm(unit);
    }
    const shown = x[i]?.width ?? textWidthEm(line, fontWeight);
    const reading = readings[i] === line ? 0 : inkX(readings[i], fontWeight)?.width ?? textWidthEm(readings[i], fontWeight);
    return Math.max(shown, reading) - degreeCut(line);
  }));
  const shifts = x.map((m, i) => unit && i === last ? 0 : m?.shift ?? 0);
  // Digits as 8 reach at least as high and low as the digits shown; other characters are kept.
  const y = ['8', ...readings].map(t => inkY(t, fontWeight));
  if (y.some(m => !m)) return { lines, width, height: lines.length * FIT_LINE_HEIGHT, shifts, shiftY: 0 };
  const ys = y as InkY[];
  const ascent = Math.max(...ys.map(m => m.ascent));
  const descent = Math.max(...ys.map(m => m.descent));
  const between = (lines.length - 1) * FIT_LINE_HEIGHT;
  // First baseline in its line box: the font's ascent plus half the leading from the top.
  const baseline = (FIT_LINE_HEIGHT - ys[0].fontAscent - ys[0].fontDescent) / 2 + ys[0].fontAscent;
  const centre = (baseline - ascent + baseline + between + descent) / 2;
  return { lines, width, height: ascent + between + descent, shifts, shiftY: lines.length * FIT_LINE_HEIGHT / 2 - centre };
}

/**
 * Largest font size at which measured lines fit a box: their glyphs reach its sides when the
 * width limits, or its top and bottom when the height limits, and are centred in it (each line
 * horizontally, the block vertically).
 *
 * @param measure Lines measured with measureTextLines.
 * @param width Box width in px.
 * @param height Box height in px.
 */
export function fitTextLines(measure: TextLinesMeasure, width: number, height: number): FitTextLayout {
  const size = width > 0 && height > 0 && measure.width > 0 ? Math.min(height / measure.height, width / measure.width) : 0;
  return { size, shiftY: measure.shiftY * size, lines: measure.lines.map((text, i) => ({ text, shift: measure.shifts[i] * size })) };
}

/**
 * The largest of several ways to lay out a text (e.g. one line, or a date over a time): a later
 * candidate is kept only when it is at least 5% larger, so the earlier (fewer lines) wins near a tie.
 *
 * @param measures Line arrangements measured with measureTextLines, in order of preference.
 * @param width Box width in px.
 * @param height Box height in px.
 */
export function fitBestTextLayout(measures: TextLinesMeasure[], width: number, height: number): FitTextLayout {
  return measures
    .map(measure => fitTextLines(measure, width, height))
    .reduce<FitTextLayout>((best, layout) => !best.lines.length || layout.size > best.size * 1.05 ? layout : best, { lines: [], size: 0, shiftY: 0 });
}

/**
 * Words of a text spread over at most `count` lines, as evenly as possible: the narrowest line
 * width at which the words fit, found by bisection, then filled word by word. Each word is
 * measured once; a line's width is the sum of its words and spaces.
 *
 * @param text Text to wrap.
 * @param count Most lines.
 * @param fontWeight CSS font weight of the text.
 */
export function balancedLines(text: string, count: number, fontWeight = 'normal'): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (count <= 1 || words.length <= 1) return [words.join(' ')];
  const widths = words.map(word => textWidthEm(word, fontWeight));
  const space = textWidthEm(' ', fontWeight);
  const pack = (maxEm: number): string[] => {
    const lines: string[][] = [];
    let lineEm = 0;
    words.forEach((word, i) => {
      if (lines.length && lineEm + space + widths[i] <= maxEm) {
        lines[lines.length - 1].push(word);
        lineEm += space + widths[i];
      } else {
        lines.push([word]);
        lineEm = widths[i];
      }
    });
    return lines.map(line => line.join(' '));
  };
  let low = Math.max(...widths);
  let high = widths.reduce((a, b) => a + b, 0) + space * (words.length - 1);
  for (let i = 0; i < 20 && high - low > 0.01; i++) {
    const mid = (low + high) / 2;
    if (pack(mid).length <= count) high = mid;
    else low = mid;
  }
  return pack(high);
}

/**
 * Line arrangements of a text for widget-fit-text: on one line, then its words spread over
 * 2, 3, … up to `maxLines` lines (each arrangement with more lines than the one before).
 *
 * @param text Text to lay out.
 * @param maxLines Most lines.
 * @param fontWeight CSS font weight of the text.
 */
export function wrapCandidates(text: string, maxLines: number, fontWeight = FIT_FONT_WEIGHT): string[][] {
  const candidates = [[text]];
  const most = Math.min(maxLines, text.trim().split(/\s+/).length);
  for (let count = 2; count <= most; count++) {
    const lines = balancedLines(text, count, fontWeight);
    if (lines.length > candidates[candidates.length - 1].length) candidates.push(lines);
  }
  return candidates;
}
