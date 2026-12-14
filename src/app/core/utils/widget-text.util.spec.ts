import { describe, expect, it } from 'vitest';
import { balancedLines, fitBestTextLayout, fitTextLines, fitSvgText, FIT_LINE_HEIGHT, measureTextLines, textWidthEm, widgetCardPadding, wrapCandidates } from './widget-text.util';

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

// The unit-test canvas measures every character alike (about 0.08 em): only proportions matter here.
describe('fitTextLines', () => {
  it('fills the width when it limits, the size not depending on the digits shown', () => {
    const one = fitTextLines(measureTextLines(['11:11']), 100, 1000);
    const eight = fitTextLines(measureTextLines(['88:88']), 100, 1000);
    expect(one.size).toBeCloseTo(100 / textWidthEm('88:88', 'bold'));
    expect(one.size).toBeCloseTo(eight.size);
  });

  it('fills the height when it limits', () => {
    const layout = fitTextLines(measureTextLines(['12', '34']), 1000, 46);
    expect(layout.size).toBeCloseTo(46 / (2 * FIT_LINE_HEIGHT));
    expect(layout.lines.map(line => line.text)).toEqual(['12', '34']);
  });

  it('has no size before the box is measured', () => {
    expect(fitTextLines(measureTextLines(['12']), 0, 0).size).toBe(0);
  });
});

describe('fitBestTextLayout', () => {
  it('keeps one line unless two are clearly larger', () => {
    const date = '14/12/2026';
    const time = '05:53:16';
    // Wide, low box: one line is larger.
    expect(fitBestTextLayout([[`${date} ${time}`], [date, time]].map(lines => measureTextLines(lines)), 600, 60).lines.length).toBe(1);
    // Narrow, tall box: two lines are larger.
    expect(fitBestTextLayout([[`${date} ${time}`], [date, time]].map(lines => measureTextLines(lines)), 100, 400).lines.length).toBe(2);
  });
});

describe('balancedLines', () => {
  it('spreads words evenly over the lines', () => {
    expect(balancedLines('one two three four', 2)).toEqual(['one two', 'three four']);
  });

  it('keeps a single word on one line', () => {
    expect(balancedLines('Sailing', 3)).toEqual(['Sailing']);
  });

  it('never uses more lines than asked', () => {
    expect(balancedLines('a b c d e f g', 3).length).toBeLessThanOrEqual(3);
  });
});

describe('wrapCandidates', () => {
  it('lists one line, then more lines up to the limit', () => {
    expect(wrapCandidates('one two three four', 3).map(lines => lines.length)).toEqual([1, 2, 3]);
  });

  it('stops at the word count', () => {
    expect(wrapCandidates('one two', Infinity).map(lines => lines.length)).toEqual([1, 2]);
  });

  it('keeps one line when wrapping is off', () => {
    expect(wrapCandidates('one two', 1)).toEqual([['one two']]);
  });
});
