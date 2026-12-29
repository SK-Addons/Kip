import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { formatNumber } from '../../../core/utils/number-format.util';
import { NO_READING, type Reading } from '../../../core/widget/widget-reading';
import { type WidgetDetail, WidgetDetailsComponent } from './widget-details.component';

const detail = (value: number | null, unit: string, decimals: number, more: Partial<Reading<number>> = {}): WidgetDetail =>
  ({ reading: { ...NO_READING, received: true, value, unit, ...more }, decimals });

describe('WidgetDetailsComponent', () => {
  let fixture: ComponentFixture<WidgetDetailsComponent>;
  const element = (): HTMLElement => fixture.nativeElement;
  const show = (...details: WidgetDetail[]) => {
    fixture.componentRef.setInput('details', details);
    fixture.detectChanges();
  };

  beforeEach(() => {
    fixture = TestBed.createComponent(WidgetDetailsComponent);
  });

  it('puts a dot between the readings that have a value, and a big power in kW', () => {
    show(detail(12, 'A', 0), detail(null, 'V', 1), detail(1500, 'W', 0));
    expect(element().textContent?.trim()).toBe(`12A · ${formatNumber(1.5, 2)}kW`);
  });

  it('masks a stale reading alone', () => {
    show(detail(12, 'A', 0), detail(40, 'W', 0, { staleness: { stale: true, since: new Date(), lastValue: 40 } }));
    expect([...element().querySelectorAll('.kip-stale-mask')].map(value => value.textContent?.trim())).toEqual(['40W']);
  });

  it('is empty when no reading has a value', () => {
    show(detail(null, 'A', 0));
    expect(element().matches(':empty')).toBe(true);
  });
});
