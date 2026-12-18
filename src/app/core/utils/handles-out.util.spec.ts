import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { hideHandlesAround, isTooSmallForHandles, showHandlesAround } from './handles-out.util';

describe('resize controls around a small widget', () => {
  const AREA = 44;
  let dashboard: HTMLElement;
  let item: HTMLElement;
  let content: HTMLElement;
  let ne: HTMLElement;
  let sw: HTMLElement;

  const addHandle = (corner: string) => {
    const handle = item.appendChild(document.createElement('div'));
    handle.className = `ui-resizable-handle ui-resizable-${corner}`;
    return handle;
  };
  const shifts = () => ['ne', 'sw'].map(corner => item.style.getPropertyValue(`--kip-handle-${corner}-shift`));
  const displays = () => ['ne', 'sw'].map(corner => item.style.getPropertyValue(`--kip-handle-${corner}-display`));
  /** Puts a control, as the styles do, with its top left corner there. */
  const place = (handle: HTMLElement, x: number, y: number) => {
    handle.getBoundingClientRect = () => new DOMRect(x, y, AREA, AREA);
  };

  beforeEach(() => {
    dashboard = document.body.appendChild(document.createElement('div'));
    dashboard.getBoundingClientRect = () => new DOMRect(0, 0, 400, 800);
    item = dashboard.appendChild(document.createElement('div'));
    item.className = 'grid-stack-item';
    content = item.appendChild(document.createElement('div'));
    content.className = 'grid-stack-item-content';
    ne = addHandle('ne');
    sw = addHandle('sw');
    place(ne, 200, 100);
    place(sw, 100, 200);
  });

  afterEach(() => dashboard.remove());

  it('reads from the styles whether the widget has room', () => {
    expect(isTooSmallForHandles(item)).toBe(false);

    content.style.setProperty('--kip-handles-fit', '0');

    expect(isTooSmallForHandles(item)).toBe(true);
  });

  it('leaves the controls where the styles put them when they are on the dashboard', () => {
    showHandlesAround(item, dashboard);

    expect(item.classList).toContain('kip-handles-out');
    expect(shifts()).toEqual(['', '']);
  });

  it('brings a control back on the dashboard along the widget', () => {
    place(ne, 380, 100);
    place(sw, 100, 790);

    showHandlesAround(item, dashboard);

    expect(shifts()).toEqual(['-24px 0px', '0px -34px']);
  });

  it('does not show a control that has no room on both sides', () => {
    place(ne, 380, -30);

    showHandlesAround(item, dashboard);

    expect(displays()).toEqual(['none', '']);
  });

  it('leaves alone a corner that the styles do not show', () => {
    const nw = addHandle('nw');
    nw.style.display = 'none';
    place(nw, -30, -30);

    showHandlesAround(item, dashboard);

    expect(item.style.getPropertyValue('--kip-handle-nw-display')).toBe('');
    expect(item.style.getPropertyValue('--kip-handle-nw-shift')).toBe('');
  });

  it('keeps their places when gridstack makes new handles, as it does when the menu opens', () => {
    place(ne, 380, 100);
    showHandlesAround(item, dashboard);

    ne.remove();
    addHandle('ne');

    expect(shifts()).toEqual(['-24px 0px', '']);
  });

  it('puts everything back', () => {
    place(ne, 380, -30);
    place(sw, -20, 200);
    showHandlesAround(item, dashboard);

    hideHandlesAround(item);

    expect(item.classList).not.toContain('kip-handles-out');
    expect([...displays(), ...shifts()]).toEqual(['', '', '', '']);
  });
});
