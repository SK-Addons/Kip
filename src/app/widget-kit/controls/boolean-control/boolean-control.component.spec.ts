import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type BooleanControl, BooleanControlComponent } from './boolean-control.component';

describe('BooleanControlComponent', () => {
  let fixture: ComponentFixture<BooleanControlComponent>;
  let emitted: boolean[];

  const make = (control: Partial<BooleanControl>): void => {
    fixture.componentRef.setInput('control', { label: 'Nav lights', type: 'toggle', color: 'contrast', value: false, ...control });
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
    make({ type: 'toggle', value: false });
    const row = el('[role=switch]');
    expect(row.getAttribute('aria-checked')).toBe('false');
    pointer(row, 'pointerdown');
    pointer(row, 'pointerup');
    expect(emitted).toEqual([true]);
  });

  it('toggle: a swipe does not operate the switch', () => {
    make({ type: 'toggle', value: true });
    const row = el('[role=switch]');
    pointer(row, 'pointerdown', 10, 10);
    pointer(row, 'pointermove', 120, 10);
    pointer(row, 'pointerup', 120, 10);
    expect(emitted).toEqual([]);
  });

  it('button: sends pressed immediately and repeats while held, stops on release', () => {
    vi.useFakeTimers();
    make({ type: 'push' });
    const button = el('button.push');
    pointer(button, 'pointerdown');
    expect(emitted.length).toBe(1);
    vi.advanceTimersByTime(250);
    expect(emitted.length).toBe(3);
    pointer(button, 'pointerup');
    vi.advanceTimersByTime(500);
    expect(emitted.length).toBe(3);
    expect(emitted.every(value => value)).toBe(true);
  });

  it('button: turning a press into a swipe stops repeating', () => {
    vi.useFakeTimers();
    make({ type: 'push' });
    const button = el('button.push');
    pointer(button, 'pointerdown', 10, 10);
    pointer(button, 'pointermove', 10, 80);
    vi.advanceTimersByTime(500);
    expect(emitted.length).toBe(1);
  });

  it('light: shows state and never emits', () => {
    make({ type: 'indicator', value: true });
    expect(el('.state').textContent?.trim()).toBe('On');
    expect(el('.light-row').classList.contains('on')).toBe(true);
    pointer(el('.light-row'), 'pointerdown');
    pointer(el('.light-row'), 'pointerup');
    expect(emitted).toEqual([]);
  });

  it('light: shows "--" and stays unlit with no reading', () => {
    make({ type: 'indicator', value: null });
    expect(el('.state').textContent?.trim()).toBe('--');
    expect(el('.light-row').classList.contains('on')).toBe(false);
    expect(el('.light-row').getAttribute('aria-label')).toBe('Nav lights no reading');
  });

  it.each([['toggle', '.switch'], ['indicator', '.light']] as const)('%s: masks its state while stale, and not its label', (type, state) => {
    make({ type, value: true, stale: true });
    expect(el(state).classList.contains('kip-stale-mask')).toBe(true);
    expect(el('.label').closest('.kip-stale-mask')).toBeNull();
    make({ type, value: true, stale: false });
    expect(el(state).classList.contains('kip-stale-mask')).toBe(false);
  });

  it('toggle: stays off and greyed with no reading, and still turns on', () => {
    make({ type: 'toggle', value: null });
    const row = el('[role=switch]');
    expect(row.classList.contains('no-reading')).toBe(true);
    expect(row.getAttribute('aria-checked')).toBe('false');
    pointer(row, 'pointerdown');
    pointer(row, 'pointerup');
    expect(emitted).toEqual([true]);
  });
});
