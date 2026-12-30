import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DataService } from '../../../../core/data/data.service';
import { fakeNotification, type FakeNotification } from '../../../../../test-helpers/notification.test-helper';
import { NotificationCardComponent } from './notification-card.component';

describe('NotificationCardComponent (NT-4)', () => {
  let fixture: ComponentFixture<NotificationCardComponent>;
  let update: BehaviorSubject<unknown>;
  const data = { readPath: vi.fn(() => update) };
  const reading = (value: unknown, displayName?: string) => ({ data: { value, timestamp: null }, state: 'normal', meta: displayName ? { displayName } : null });

  beforeEach(() => {
    vi.clearAllMocks();
    update = new BehaviorSubject<unknown>(reading(null));
    TestBed.overrideProvider(DataService, { useValue: data });
    fixture = TestBed.createComponent(NotificationCardComponent);
  });

  const show = (change: FakeNotification, vessel = ''): void => {
    const item = fakeNotification(change);
    fixture.componentRef.setInput('item', item);
    fixture.componentRef.setInput('now', Date.parse(item.since) + 34 * 60_000);
    fixture.componentRef.setInput('vessel', vessel);
    fixture.detectChanges();
  };
  const text = (selector: string): string | undefined => (fixture.nativeElement as HTMLElement).querySelector(selector)?.textContent?.trim();

  it('says the message as Signal K writes it, for how long, and names the level to the screen readers', () => {
    show({ value: { message: 'House battery at or below 11.8' } });
    expect(text('.title')).toBe('House battery at or below 11.8');
    expect(text('.duration')).toBe('34 min');
    expect(fixture.nativeElement.querySelector('.icon').getAttribute('aria-label')).toBe('Alarm');
    expect(fixture.nativeElement.querySelector('article').classList).toContain('state-alarm');
    expect(text('.place')).toBeUndefined();
    expect(text('.where')).toBeUndefined();
  });

  it('shows the place, else the position it was raised at', () => {
    const position = { latitude: 45.465, longitude: -73.502 };
    show({ value: { position } });
    expect(text('.where')).toBe("45° 27.90' N  073° 30.12' W");
    show({ value: { position, location: 'Engine room' } });
    expect(text('.place')).toBe('Engine room');
    expect(text('.where')).toBeUndefined();
  });

  it('names the vessel when it is not ours, and reads no path of our boat for it', () => {
    show({ context: 'vessels.urn:mrn:imo:mmsi:123456789', value: { position: { latitude: 1, longitude: 2 } } }, 'Blue Heron');
    expect(text('.where')).toBe('Blue Heron');
    expect(data.readPath).not.toHaveBeenCalled();
  });

  it('names what the value is, unless the message says it already', () => {
    show({ value: { message: 'Too hot' } });
    update.next(reading(380, 'Port engine'));
    fixture.detectChanges();
    expect(text('.where')).toBe('Port engine');

    update.next(reading(380));
    fixture.detectChanges();
    expect(text('.where')).toBe('propulsion.port.temperature');

    show({ value: { message: 'propulsion.port.temperature above 370' } });
    expect(text('.where')).toBeUndefined();
  });

  it('has the name of its path as its title when it has no message', () => {
    show({ value: { message: '' } });
    expect(text('.title')).toBe('propulsion.port.temperature');
    expect(text('.where')).toBeUndefined();
  });
});
