import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { showTaps } from './tap-feedback.util';

describe('showTaps', () => {
  const isKeyboard = vi.fn(() => false);
  let stop: () => void;
  const tapped = () => Array.from(document.querySelectorAll('.kip-tapped')).map(({ id }) => id);
  const click = (id: string) => document.getElementById(id)!.dispatchEvent(new MouseEvent('click', { bubbles: true }));

  beforeEach(() => {
    vi.useFakeTimers();
    isKeyboard.mockReturnValue(false);
    document.body.innerHTML = `
      <button id="button"><span id="label">Open</span></button>
      <div id="row" class="kip-tappable"><span id="cell">Speed</span><button id="copy">Copy</button></div>
      <p id="text">Text</p>`;
    stop = showTaps({ isKeyboard });
  });
  afterEach(() => {
    stop();
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('shows what was tapped for a moment, wherever in it the finger was', () => {
    click('label');
    expect(tapped()).toEqual(['button']);
    vi.runAllTimers();
    expect(tapped()).toEqual([]);
  });

  it('shows the button in a row, not the row, and the row elsewhere', () => {
    click('copy');
    expect(tapped()).toEqual(['copy']);
    vi.runAllTimers();
    click('cell');
    expect(tapped()).toEqual(['row']);
  });

  it('shows a tap that the element keeps for itself', () => {
    document.getElementById('copy')!.addEventListener('click', event => event.stopPropagation());
    click('copy');
    expect(tapped()).toEqual(['copy']);
  });

  it('shows nothing on what takes no click, nor for a touch that scrolls, nor for a key', () => {
    click('text');
    document.getElementById('button')!.dispatchEvent(new Event('touchstart', { bubbles: true }));
    isKeyboard.mockReturnValue(true);
    click('button');
    expect(tapped()).toEqual([]);
  });

  it('leaves nothing once stopped', () => {
    click('button');
    stop();
    expect(tapped()).toEqual([]);
    click('button');
    expect(tapped()).toEqual([]);
  });
});
