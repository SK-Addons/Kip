import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatIconTestingModule } from '@angular/material/icon/testing';
import { By } from '@angular/platform-browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Dashboard } from '../../../core/dashboard/dashboard.service';
import { KipResizeObserverDirective } from '../../../core/utils/kip-resize-observer.directive';
import { DashboardScrollerComponent } from './dashboard-scroller.component';

/** Longer than the indicator stays. */
const LONG_ENOUGH_MS = 5000;

describe('DashboardScrollerComponent', () => {
  let fixture: ComponentFixture<DashboardScrollerComponent>;
  let element: HTMLElement;

  const dashboards = (count: number): Dashboard[] =>
    Array.from({ length: count }, (_, i) => ({ id: `${i}`, name: `Board ${i}`, icon: `dashboard-${i}`, configuration: [] }));

  let swipes = 0;
  /** Opens a dashboard, by a swipe or in another way. */
  const show = (list: Dashboard[] | null, page: number | null, swiped = true): void => {
    fixture.componentRef.setInput('cycle', swiped ? ++swipes : null);
    fixture.componentRef.setInput('dashboards', list);
    fixture.componentRef.setInput('activePage', page);
    fixture.detectChanges();
  };
  const resize = (height: number): void => {
    fixture.debugElement.query(By.directive(KipResizeObserverDirective)).triggerEventHandler('kipResize', { height });
    fixture.detectChanges();
  };
  const wait = (ms: number): void => {
    vi.advanceTimersByTime(ms);
    fixture.detectChanges();
  };

  const isVisible = (): boolean => !!element.querySelector('.indicator.visible');
  const name = (): string | undefined => element.querySelector('.name')?.textContent?.trim();
  /** The icons in the pill, by their distance (in places) from its middle. */
  const wheel = (): Map<number, string> => {
    const turned = /translateY\((-?\d+)px\)/.exec(element.querySelector<HTMLElement>('.active .wheel')!.style.transform)![1];
    const place = Number(turned) / Number(fixture.nativeElement.style.getPropertyValue('--cell-height').replace('px', ''));
    return new Map([...element.querySelectorAll<HTMLElement>('.active mat-icon')].map(icon =>
      [Number(icon.style.getPropertyValue('--place')) + place, icon.getAttribute('data-mat-icon-name')!]));
  };
  const cells = (): number => Number(fixture.nativeElement.style.getPropertyValue('--cells'));

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({ imports: [DashboardScrollerComponent, MatIconTestingModule] });
    fixture = TestBed.createComponent(DashboardScrollerComponent);
    element = fixture.nativeElement;
    resize(500);
  });

  afterEach(() => vi.useRealTimers());

  it('shows the name and the icon of the active dashboard, then hides', () => {
    show(dashboards(3), 1);
    expect(isVisible()).toBe(true);
    expect(name()).toBe('Board 1');
    expect(wheel().get(0)).toBe('dashboard-1');

    wait(LONG_ENOUGH_MS);
    expect(isVisible()).toBe(false);
  });

  it('waits for its height, so that it does not change size once shown', () => {
    resize(0);
    show(dashboards(7), 3);
    expect(isVisible()).toBe(false);
    expect(name()).toBeUndefined();
    resize(500);
    expect(isVisible()).toBe(true);
    expect(name()).toBe('Board 3');
  });

  it('does not show again when the screen changes size', () => {
    show(dashboards(7), 3);
    wait(LONG_ENOUGH_MS);
    resize(300);
    expect(isVisible()).toBe(false);
  });

  it('stays while the dashboard keeps changing', () => {
    show(dashboards(3), 0);
    for (const page of [1, 2, 0, 1]) {
      wait(500);
      show(dashboards(3), page);
      expect(isVisible()).toBe(true);
    }
    wait(500);
    expect(isVisible()).toBe(true);
    wait(LONG_ENOUGH_MS);
    expect(isVisible()).toBe(false);
  });

  it('does not show when the list of dashboards changes after a swipe', () => {
    show(dashboards(3), 1);
    wait(LONG_ENOUGH_MS);
    fixture.componentRef.setInput('dashboards', dashboards(4));
    fixture.componentRef.setInput('activePage', 2);
    fixture.detectChanges();
    expect(isVisible()).toBe(false);
  });

  it('does not show with one dashboard, none, or no active one', () => {
    show(dashboards(1), 0);
    expect(isVisible()).toBe(false);
    show(null, 0);
    expect(isVisible()).toBe(false);
    show(dashboards(3), null);
    expect(isVisible()).toBe(false);
    expect(name()).toBeUndefined();
  });

  it('shows only for a swipe, not for a dashboard opened in another way', () => {
    const all = dashboards(3);
    show(all, 1, false);
    expect(isVisible()).toBe(false);

    show(all, 2);
    expect(isVisible()).toBe(true);

    show(all, 0, false);
    expect(isVisible()).toBe(false);
  });

  it('names a dashboard without a name by its position, as the Actions bar', () => {
    show([...dashboards(1), { id: 'x', configuration: [] }], 1);
    expect(name()).toBe('Dashboard 2');
  });

  it('puts the icon of the active dashboard in the pill, between its neighbours, on any change', () => {
    const all = dashboards(7);
    for (const page of [0, 1, 2, 6, 0, 6, 5, 1, 4, 0, 3]) {
      show(all, page);
      expect(wheel().get(0)).toBe(`dashboard-${page}`);
      expect(wheel().get(1)).toBe(`dashboard-${(page + 1) % 7}`);
      expect(wheel().get(-1)).toBe(`dashboard-${(page + 6) % 7}`);
    }
  });

  it('goes on turning the same way from the last dashboard to the first, and back', () => {
    const all = dashboards(5);
    const turned = (): string => element.querySelector<HTMLElement>('.active .wheel')!.style.transform;
    show(all, 4);
    expect(turned()).toBe('translateY(-144px)');
    show(all, 0);
    expect(turned()).toBe('translateY(-180px)');
    show(all, 4);
    expect(turned()).toBe('translateY(-144px)');
  });

  it('draws the icons that leave the bar, so that the wheel turns without a hole', () => {
    const all = dashboards(12);
    show(all, 0);
    show(all, 1);
    const half = Math.floor(cells() / 2);
    for (let place = -1 - half; place <= half; place++) {
      expect(wheel().has(place)).toBe(true);
    }
  });

  it('keeps the same icons in the bar and in the pill', () => {
    show(dashboards(6), 5);
    const names = (part: string): (string | null)[] =>
      [...element.querySelectorAll(`${part} mat-icon`)].map(icon => icon.getAttribute('data-mat-icon-name'));
    expect(names('.resting')).toEqual(names('.active'));
  });

  it('shows as many icons as fit the height, an odd number and no dashboard twice', () => {
    const shown = (count: number, height: number): number => {
      resize(height);
      show(dashboards(count), 0);
      return cells();
    };
    expect(shown(40, 1000)).toBe(25);
    expect(shown(12, 1000)).toBe(11);
    expect(shown(6, 1000)).toBe(5);
    expect(shown(3, 1000)).toBe(3);
    expect(shown(2, 1000)).toBe(3);
    expect(shown(12, 260)).toBe(5);
    expect(shown(12, 100)).toBe(3);
  });

  it('fades the ends of the bar only when the height is too small for all the dashboards', () => {
    const fades = (count: number, height: number): boolean => {
      resize(height);
      show(dashboards(count), 0);
      return !!element.querySelector('.resting.cut');
    };
    expect(fades(3, 1000)).toBe(false);
    expect(fades(6, 1000)).toBe(false);
    expect(fades(200, 1000)).toBe(true);
    expect(fades(6, 260)).toBe(true);
    expect(fades(3, 100)).toBe(false);
  });

  it('keeps the bar away from the top and the bottom of the screen', () => {
    for (let height = 320; height <= 1400; height += 10) {
      resize(height);
      show(dashboards(60), 0);
      expect(height - cells() * 36 - 6).toBeGreaterThanOrEqual(48);
    }
  });
});
