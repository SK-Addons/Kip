import { Component } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { MatChipsModule } from '@angular/material/chips';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ChipRowComponent } from './chip-row.component';

@Component({
  imports: [ChipRowComponent, MatChipsModule],
  template: `<chip-row name="filters"><mat-chip-listbox><mat-chip-option>Stale</mat-chip-option></mat-chip-listbox></chip-row>`
})
class HostComponent {}

describe('ChipRowComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let row: HTMLElement;

  const arrows = () => [...(fixture.nativeElement as HTMLElement).querySelectorAll('button.scroll')].map(button => button.getAttribute('aria-label'));
  /** The row, 100px wide, scrolled to `scrollLeft` over chips of `scrollWidth`. */
  const scrollTo = async (scrollLeft: number, scrollWidth = 300) => {
    for (const [name, value] of Object.entries({ scrollLeft, scrollWidth, clientWidth: 100 })) {
      Object.defineProperty(row, name, { value, configurable: true });
    }
    row.dispatchEvent(new Event('scroll'));
    await fixture.whenStable();
  };

  beforeEach(async () => {
    fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    row = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.row')!;
  });

  it('shows the chips given to it', () => {
    expect(row.querySelector('mat-chip-option')?.textContent).toContain('Stale');
  });

  it('shows an arrow and a fade only on a side that hides chips', async () => {
    await scrollTo(0, 100);
    expect(arrows()).toEqual([]);

    await scrollTo(0);
    expect(arrows()).toEqual(['Scroll the filters right']);
    expect([row.classList.contains('fade-left'), row.classList.contains('fade-right')]).toEqual([false, true]);

    await scrollTo(100);
    expect(arrows()).toEqual(['Scroll the filters left', 'Scroll the filters right']);

    await scrollTo(200);
    expect(arrows()).toEqual(['Scroll the filters left']);
  });

  it.each([
    ['sideways', { deltaX: 40, deltaY: 5 }, 140],
    ['up and down', { deltaX: 0, deltaY: -30 }, 70],
    ['by lines', { deltaY: 3, deltaMode: 1 }, 148]
  ])('scrolls with a trackpad or a wheel, %s', (_name, wheel, scrollLeft) => {
    Object.defineProperty(row, 'scrollLeft', { value: 100, writable: true, configurable: true });
    const event = new WheelEvent('wheel', { ...wheel, cancelable: true });

    row.dispatchEvent(event);

    expect(row.scrollLeft).toBe(scrollLeft);
    expect(event.defaultPrevented).toBe(true);
  });

  it('leaves the wheel to the browser at its end, and for a zoom', () => {
    // A row that cannot go further keeps its place.
    Object.defineProperty(row, 'scrollLeft', { get: () => 200, set: () => undefined, configurable: true });
    const atEnd = new WheelEvent('wheel', { deltaY: 40, cancelable: true });
    row.dispatchEvent(atEnd);
    expect(atEnd.defaultPrevented).toBe(false);

    Object.defineProperty(row, 'scrollLeft', { value: 100, writable: true, configurable: true });
    row.dispatchEvent(new WheelEvent('wheel', { deltaY: 40, ctrlKey: true, cancelable: true }));
    expect(row.scrollLeft).toBe(100);
  });

  it('scrolls most of its width with an arrow', async () => {
    row.scrollBy = vi.fn();
    await scrollTo(100);

    for (const button of (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('button.scroll')) button.click();

    expect(vi.mocked(row.scrollBy).mock.calls).toEqual([[{ left: -80, behavior: 'smooth' }], [{ left: 80, behavior: 'smooth' }]]);
  });
});
