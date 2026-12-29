import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { NO_READING, type Reading } from '../../../core/widget/widget-reading';
import { LevelBarComponent } from './level-bar.component';

describe('LevelBarComponent', () => {
  let fixture: ComponentFixture<LevelBarComponent>;
  const reading: Reading<number> = { ...NO_READING, value: 40, received: true };
  const host = () => fixture.nativeElement as HTMLElement;
  const set = (inputs: Record<string, unknown>) => {
    Object.entries(inputs).forEach(([name, value]) => fixture.componentRef.setInput(name, value));
    fixture.detectChanges();
  };

  beforeEach(() => {
    fixture = TestBed.createComponent(LevelBarComponent);
    set({ reading, pct: 40, color: 'red' });
  });

  it('fills the bar in its colour', () => {
    const fill = host().querySelector('i')!;
    expect([fill.style.width, fill.style.background]).toEqual(['40%', 'red']);
    expect(host().querySelector('b')).toBeNull();
  });

  it('draws the zones', () => {
    set({ bands: [{ left: 75, width: 25, color: 'orange' }] });
    const band = host().querySelector('b')!;
    expect([band.style.left, band.style.width, band.style.background]).toEqual(['75%', '25%', 'orange']);
  });

  it('masks itself while its reading is stale', () => {
    expect(host().classList).not.toContain('kip-stale-mask');
    set({ reading: { ...reading, staleness: { stale: true, since: null, lastValue: 40 } } });
    expect(host().classList).toContain('kip-stale-mask');
  });
});
