import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DataService, FRESH_STALENESS } from '../../../../core/data/data.service';
import type { IEmergency } from '../../../../core/notifications/emergency';
import { fakeEmergency, fakeNotification, NO_SITUATION, NOTIFICATION_STATUS, type FakeNotification } from '../../../../../test-helpers/notification.test-helper';
import { EmergencyCardComponent } from './emergency-card.component';

const HERON = 'vessels.urn:mrn:imo:mmsi:316000002';

describe('EmergencyCardComponent (NT-2, NT-3)', () => {
  let fixture: ComponentFixture<EmergencyCardComponent>;
  const bilge = { data: { value: 0.34, timestamp: null }, state: 'emergency', staleness: FRESH_STALENESS,
    meta: { displayName: 'Bilge level', units: 'm', zones: [{ lower: 0.3, state: 'emergency' }] } };
  const data = { readPath: vi.fn(() => new BehaviorSubject<unknown>(bilge)), readObject: vi.fn(), getPathUnitType: () => 'm' };

  beforeEach(() => {
    data.readPath.mockClear();
    TestBed.overrideProvider(DataService, { useValue: data });
    fixture = TestBed.createComponent(EmergencyCardComponent);
    fixture.componentRef.setInput('situation', NO_SITUATION);
  });

  const show = (change: FakeNotification, known: Partial<IEmergency> = {}, inputs: Record<string, unknown> = {}): HTMLElement => {
    const item = fakeNotification({ ...change, value: { state: 'emergency', message: '', ...change.value } });
    for (const [name, value] of Object.entries({ emergency: fakeEmergency({ item, ...known }), now: Date.parse(item.since) + 3 * 60_000, large: false, inPlace: false, ...inputs })) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
    return fixture.nativeElement;
  };
  const text = (selector: string) => (fixture.nativeElement as HTMLElement).querySelector(selector)?.textContent?.trim();

  it('says who, what and for how long, and tells the screen readers that it is an emergency', () => {
    show({ context: HERON, path: 'notifications.sinking' }, {}, { vessel: 'Blue Heron' });
    expect([text('.heading'), text('.title'), text('.duration')]).toEqual(['Blue Heron', 'Sinking', '3 min']);
    expect(fixture.nativeElement.querySelector('.icon').getAttribute('aria-label')).toBe('Emergency');
    expect(fixture.nativeElement.querySelector('fact-table')).toBeNull();
    expect(fixture.nativeElement.querySelector('details-button button').getAttribute('aria-label')).toBe('Details: Blue Heron, Sinking');
  });

  it('blinks until the alarm is stopped', () => {
    expect(show({ path: 'notifications.fire' }).querySelector('.blink')).not.toBeNull();
    expect(show({ path: 'notifications.fire', value: { status: { ...NOTIFICATION_STATUS, acknowledged: true } } }).querySelector('.blink')).toBeNull();
  });

  it('points the arrow to the side to turn to', () => {
    const arrow = show({ path: 'notifications.mob' }, { turn: -22 }).querySelector<HTMLElement>('.arrow')!;
    expect(arrow.style.rotate).toBe('-22deg');
    expect(arrow.classList).toContain('port');
    expect(text('.turn')).toContain('22° to port');
  });

  it('reads the value of the path of an emergency of no known type of our boat only, and puts it over its zones once large', () => {
    show({ path: 'notifications.fire' });
    show({ context: HERON, path: 'notifications.tanks.bilge' });
    expect(data.readPath).not.toHaveBeenCalled();

    const small = show({ path: 'notifications.tanks.bilge', value: { message: 'High water' } });
    expect(data.readPath).toHaveBeenCalledWith('self.tanks.bilge');
    TestBed.tick();
    fixture.detectChanges();
    expect(text('.figure .label')).toBe('Bilge level');
    expect(small.querySelector('zones-bar')).toBeNull();
    expect(show({ path: 'notifications.tanks.bilge' }, {}, { large: true }).querySelector('zones-bar .bar')).not.toBeNull();
  });

  it('has no Details on a phone for a man overboard of our boat or a beacon: all is there', () => {
    const hasDetails = (change: FakeNotification, inPlace = true) => show(change, {}, { inPlace }).querySelector('details-button') !== null;
    expect(hasDetails({ path: 'notifications.mob' })).toBe(false);
    expect(hasDetails({ path: 'notifications.mob.974123456' })).toBe(false);
    expect(hasDetails({ path: 'notifications.fire' })).toBe(true);
    expect(hasDetails({ context: HERON, path: 'notifications.mob' })).toBe(true);
    expect(hasDetails({ path: 'notifications.mob' }, false)).toBe(true);
  });

  it('asks for the other size with its own element', () => {
    const asked = vi.fn();
    fixture.componentInstance.details.subscribe(asked);
    show({ path: 'notifications.fire' }).querySelector<HTMLButtonElement>('details-button button')!.click();
    expect(asked).toHaveBeenCalledWith(fixture.nativeElement);
  });
});
