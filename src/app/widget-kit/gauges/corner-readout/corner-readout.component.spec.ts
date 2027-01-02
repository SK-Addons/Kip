import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { States } from '../../../core/interfaces/signalk-interfaces';
import { NO_READING, type Reading } from '../../runtime/widget-reading';
import { formatNumber } from '../../text/number-format.util';
import { CornerReadoutComponent } from './corner-readout.component';

describe('CornerReadoutComponent', () => {
  let fixture: ComponentFixture<CornerReadoutComponent>;
  const host = (): HTMLElement => fixture.nativeElement;
  const value = (): HTMLElement => host().querySelector<HTMLElement>('.value')!;
  /** The font size that the label and the height follow, and the one of the value. */
  const sizes = () => [host(), value()].map(element => parseFloat(element.style.fontSize));

  const show = (reading: Partial<Reading<number>>, inputs: Record<string, unknown> = {}): void => {
    fixture.componentRef.setInput('reading', { ...NO_READING, received: true, unit: 'kn', ...reading });
    Object.entries(inputs).forEach(([key, input]) => fixture.componentRef.setInput(key, input));
    fixture.detectChanges();
  };

  beforeEach(() => {
    fixture = TestBed.createComponent(CornerReadoutComponent);
    fixture.componentRef.setInput('corner', 'topLeft');
    fixture.componentRef.setInput('label', 'AWS');
    fixture.componentRef.setInput('room', 40);
  });

  it('shows its label, its value and its unit in its corner', () => {
    show({ value: 9.14 });
    expect(host().textContent?.replace(/\s/g, '')).toBe(`AWS${formatNumber(9.1, 1)}kn`);
    expect(host().classList).toContain('topLeft');
  });

  it('keeps the size of the label whatever the value, and makes only a value too long smaller', () => {
    show({ value: 9.1 });
    expect(sizes()).toEqual([40, 40]);
    show({ value: 10.1 });
    expect(sizes()).toEqual([40, 40]);

    show({ value: 100.1 });
    expect(sizes()[0]).toBe(40);
    expect(sizes()[1]).toBeLessThan(40);
  });

  it('takes the size chosen for the label and the value, where a long value has the room to keep it', () => {
    show({ value: 9.1 }, { size: 'large' });
    const [large] = sizes();
    show({ value: 9.1 }, { size: 'medium' });
    const [medium, mediumValue] = sizes();
    expect(mediumValue).toBe(medium);
    show({ value: 100.1 }, { size: 'small' });
    const [small, smallValue] = sizes();
    expect(smallValue).toBe(small);
    expect(large).toBeGreaterThan(medium);
    expect(medium).toBeGreaterThan(small);
  });

  it('gives the value the colour of its zone, unless it is turned off', () => {
    show({ value: 9.1, state: States.Warn });
    expect(value().style.color).toBe('var(--kip-zone-warn-color)');
    show({ value: 9.1, state: States.Nominal });
    expect(value().style.color).toBe('');
    show({ value: 9.1, state: States.Warn }, { ignoreZones: true });
    expect(value().style.color).toBe('');
  });

  it('gives its label the dim shade of its colour', () => {
    const label = () => host().querySelector<HTMLElement>('.label')!.style.color;
    show({ value: 9.1, state: States.Alarm });
    expect(label()).toBe('var(--kip-contrast-dim-color)');
    show({ value: 9.1, state: States.Alarm }, { color: 'orange' });
    expect(label()).toBe('var(--kip-orange-dim-color)');
  });

  it('is under one stale mask, its label included, while the reading is stale', () => {
    show({ value: 9.1, staleness: { stale: true, since: null, lastValue: 9.1 } });
    expect(host().classList).toContain('kip-stale-mask');
    expect(value().classList).not.toContain('kip-stale-mask');
    show({ value: 9.2 });
    expect(host().classList).not.toContain('kip-stale-mask');
  });

  it('gives the value its own colour, decimals and north, and a small line under it', () => {
    show({ value: 62.2, unit: '°' }, { valueColor: 'blue', decimals: 0, reference: 'T', detail: { label: 'TURN', reading: { ...NO_READING, received: true, value: 84, unit: '°' } } });

    expect(host().querySelector<HTMLElement>('.line')!.style.color).toBe('blue');
    expect(host().querySelector('.line')!.textContent?.replace(/\s/g, '')).toBe('62°T');
    expect(host().querySelector('.detail')!.textContent?.replace(/\s/g, '')).toBe('TURN84°');
  });

  it('gives neither the value nor the small line the colour of a zone when zones are ignored', () => {
    const detail = { label: 'BRG', reading: { ...NO_READING, received: true, value: 110, unit: '°T', state: States.Alarm } };
    const colours = () => [value(), host().querySelector<HTMLElement>('.detail widget-value')!].map(element => element.style.color);
    show({ value: 4.8, state: States.Warn }, { detail });
    expect(colours()).toEqual(['var(--kip-zone-warn-color)', 'var(--kip-zone-alarm-color)']);

    show({ value: 4.8, state: States.Warn }, { ignoreZones: true });
    expect(colours()).toEqual(['', '']);
  });

  it('masks only what is stale of the value and its small line, or the corner once both are', () => {
    const staleness = { stale: true, since: null, lastValue: 110 };
    const bearing = { ...NO_READING, received: true, value: 110, unit: '°T', staleness };
    const isMasked = (selector: string) => host().querySelector(selector)!.classList.contains('kip-stale-mask');
    show({ value: 4.8 }, { detail: { label: 'BRG', reading: bearing } });
    expect([host().classList.contains('kip-stale-mask'), isMasked('.value'), isMasked('.detail widget-value')]).toEqual([false, false, true]);

    show({ value: 4.8, staleness: { stale: true, since: null, lastValue: 4.8 } });
    expect([host().classList.contains('kip-stale-mask'), isMasked('.value'), isMasked('.detail widget-value')]).toEqual([true, false, false]);
  });

  it('keeps the place of the small line when asked to', () => {
    show({ value: 4.8 });
    expect(host().querySelector('.detail')).toBeNull();
    show({ value: 4.8 }, { keepsDetailLine: true });
    expect(host().querySelector('.detail')).not.toBeNull();
  });
});
