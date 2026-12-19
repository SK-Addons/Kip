import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IDynamicControl } from '../../../core/interfaces/widgets-interface';
import { BooleanControlComponent } from './boolean-control.component';

describe('BooleanControlComponent', () => {
  let fixture: ComponentFixture<BooleanControlComponent>;
  let emitted: IDynamicControl[];

  const make = (control: Partial<IDynamicControl>): void => {
    fixture.componentRef.setInput('control', { ctrlLabel: 'Nav lights', type: '1', pathID: 'p1', color: 'contrast', value: false, ...control });
    fixture.detectChanges();
  };
  const el = (selector: string): HTMLElement => fixture.nativeElement.querySelector(selector);
  // jsdom has no PointerEvent: a MouseEvent with a pointerId is handled the same way.
  const pointer = (target: HTMLElement, type: string, x = 10, y = 10): void => {
    const event = new MouseEvent(type, { clientX: x, clientY: y, bubbles: true });
    Object.defineProperty(event, 'pointerId', { value: 1 });
    target.dispatchEvent(event);
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [BooleanControlComponent] }).compileComponents();
    fixture = TestBed.createComponent(BooleanControlComponent);
    emitted = [];
    fixture.componentInstance.toggleClick.subscribe(c => emitted.push(c));
  });

  afterEach(() => vi.useRealTimers());

  it('toggle: a tap requests the opposite state', () => {
    make({ type: '1', value: false });
    const row = el('[role=switch]');
    expect(row.getAttribute('aria-checked')).toBe('false');
    pointer(row, 'pointerdown');
    pointer(row, 'pointerup');
    expect(emitted.map(c => c.value)).toEqual([true]);
  });

  it('toggle: a swipe does not operate the switch', () => {
    make({ type: '1', value: true });
    const row = el('[role=switch]');
    pointer(row, 'pointerdown', 10, 10);
    pointer(row, 'pointermove', 120, 10);
    pointer(row, 'pointerup', 120, 10);
    expect(emitted).toEqual([]);
  });

  it('button: sends pressed immediately and repeats while held, stops on release', () => {
    vi.useFakeTimers();
    make({ type: '2' });
    const button = el('button.push');
    pointer(button, 'pointerdown');
    expect(emitted.length).toBe(1);
    vi.advanceTimersByTime(250);
    expect(emitted.length).toBe(3);
    pointer(button, 'pointerup');
    vi.advanceTimersByTime(500);
    expect(emitted.length).toBe(3);
    expect(emitted.every(c => c.value === true)).toBe(true);
  });

  it('button: turning a press into a swipe stops repeating', () => {
    vi.useFakeTimers();
    make({ type: '2' });
    const button = el('button.push');
    pointer(button, 'pointerdown', 10, 10);
    pointer(button, 'pointermove', 10, 80);
    vi.advanceTimersByTime(500);
    expect(emitted.length).toBe(1);
  });

  it('light: shows state and never emits', () => {
    make({ type: '3', value: true });
    expect(el('.state').textContent?.trim()).toBe('On');
    expect(el('.light-row').classList.contains('on')).toBe(true);
    pointer(el('.light-row'), 'pointerdown');
    pointer(el('.light-row'), 'pointerup');
    expect(emitted).toEqual([]);
  });

  it('light: shows "--" and stays unlit with no reading', () => {
    make({ type: '3', value: null });
    expect(el('.state').textContent?.trim()).toBe('--');
    expect(el('.light-row').classList.contains('on')).toBe(false);
    expect(el('.light-row').getAttribute('aria-label')).toBe('Nav lights no reading');
  });

  it('toggle: stays off and greyed with no reading, and still turns on', () => {
    make({ type: '1', value: null });
    const row = el('[role=switch]');
    expect(row.classList.contains('no-reading')).toBe(true);
    expect(row.getAttribute('aria-checked')).toBe('false');
    pointer(row, 'pointerdown');
    pointer(row, 'pointerup');
    expect(emitted.map(c => c.value)).toEqual([true]);
  });
});
