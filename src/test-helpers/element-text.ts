/**
 * The text of an element as it reads: the line breaks and spaces of its template become one space. The no-break spaces
 * stay: some languages write them in their numbers, so `\s` would make a test fail in those languages only.
 *
 * @param element The element; none gives an empty text.
 * @example expect(elementText(row)).toBe(`${formatNumber(1240, 0)}W`)
 */
export function elementText(element: Element | null | undefined): string {
  return element?.textContent?.replace(/[ \n]+/g, ' ').trim() ?? '';
}
