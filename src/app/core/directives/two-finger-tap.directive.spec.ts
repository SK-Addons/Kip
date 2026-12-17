import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TwoFingerTapDirective } from './two-finger-tap.directive';

@Component({
  imports: [TwoFingerTapDirective],
  template: '<div twoFingerTap [twoFingerTapEnabled]="enabled()" (twoFingerTap)="onTap()"></div>'
})
class HostComponent {
  readonly enabled = signal(true);
  readonly onTap = vi.fn();
}

describe('TwoFingerTapDirective', () => {
  let fixture: ComponentFixture<HostComponent>;
  let onTap: HostComponent['onTap'];

  const send = (type: 'down' | 'move' | 'up' | 'cancel', pointerId: number, clientX = pointerId * 100, pointerType = 'touch') => {
    const event = new PointerEvent(`pointer${type}`, { bubbles: true, cancelable: true, pointerId, clientX, pointerType });
    fixture.nativeElement.querySelector('div').dispatchEvent(event);
    return event;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    ({ onTap } = fixture.componentInstance);
  });

  afterEach(() => vi.useRealTimers());

  it('sends one tap when the second finger lifts, and keeps that release from doing anything else', () => {
    send('down', 1);
    send('down', 2);
    send('up', 1);
    expect(onTap).not.toHaveBeenCalled();

    const release = send('up', 2);

    expect(onTap).toHaveBeenCalledTimes(1);
    expect(release.defaultPrevented).toBe(true);
  });

  it.each<[string, () => void]>([
    ['one finger', () => { send('down', 1); send('up', 1); }],
    ['two fingers of which one moves', () => { send('down', 1); send('down', 2); send('move', 2, 260); send('up', 1); send('up', 2); }],
    ['two fingers that stay', () => { send('down', 1); send('down', 2); vi.advanceTimersByTime(500); send('up', 1); send('up', 2); }],
    ['three fingers', () => { [1, 2, 3].forEach(id => send('down', id)); [1, 2, 3].forEach(id => send('up', id)); }],
    ['a touch that the browser takes', () => { send('down', 1); send('down', 2); send('cancel', 1); send('cancel', 2); }],
    ['a mouse', () => { send('down', 1, 0, 'mouse'); send('down', 2, 0, 'mouse'); send('up', 1, 0, 'mouse'); send('up', 2, 0, 'mouse'); }]
  ])('takes %s for something else, and still sees the next tap', (_, touch) => {
    touch();
    expect(onTap).not.toHaveBeenCalled();

    send('down', 1);
    send('down', 2);
    send('up', 1);
    send('up', 2);
    expect(onTap).toHaveBeenCalledTimes(1);
  });

  it('sends nothing while it is off', () => {
    fixture.componentInstance.enabled.set(false);
    fixture.detectChanges();

    send('down', 1);
    send('down', 2);
    send('up', 1);
    send('up', 2);

    expect(onTap).not.toHaveBeenCalled();
  });
});
