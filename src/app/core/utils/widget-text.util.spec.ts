import { describe, expect, it } from 'vitest';
import { fitSvgText, textWidthEm, widgetCardPadding } from './widget-text.util';

/** Text element whose measured width is 0.5 × font size per character. */
function textElement(): SVGTextElement {
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'text') as SVGTextElement;
  el.getComputedTextLength = () => (el.textContent ?? '').length * parseFloat(el.style.fontSize) * 0.5;
  return el;
}

describe('fitSvgText', () => {
  it('keeps the largest size when the text fits', () => {
    const el = textElement();
    fitSvgText(el, 'Heading', 130, 18, 12); // 7 × 9 = 63
    expect(el.textContent).toBe('Heading');
    expect(el.style.fontSize).toBe('18px');
  });

  it('shrinks the font so a longer text fits', () => {
    const el = textElement();
    fitSvgText(el, 'Heading Magnetic', 130, 18, 12); // 16 × 9 = 144 at 18px
    expect(el.textContent).toBe('Heading Magnetic');
    expect(el.style.fontSize).toBe('16px');
    expect(el.getComputedTextLength()).toBeLessThanOrEqual(130);
  });

  it('cuts the text with an ellipsis below the smallest size', () => {
    const el = textElement();
    fitSvgText(el, 'Port engine coolant temperature', 130, 18, 12);
    expect(el.style.fontSize).toBe('12px');
    expect(el.textContent?.endsWith('…')).toBe(true);
    expect(el.getComputedTextLength()).toBeLessThanOrEqual(130);
  });
});


describe('textWidthEm', () => {
  it('is empty for no text and grows with the text', () => {
    expect(textWidthEm('')).toBe(0);
    expect(textWidthEm('10.0')).toBeGreaterThan(textWidthEm('1.0'));
  });
});

describe('widgetCardPadding', () => {
  it('reads the --kip-widget-card-padding token, 10 px by default', () => {
    expect(widgetCardPadding()).toBe(10);
    document.documentElement.style.setProperty('--kip-widget-card-padding', '12px');
    expect(widgetCardPadding()).toBe(12);
    document.documentElement.style.removeProperty('--kip-widget-card-padding');
  });
});
