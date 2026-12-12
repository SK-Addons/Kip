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

