import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AisProcessingService } from '../../../../core/data/ais-processing.service';
import { DataService, FRESH_STALENESS } from '../../../../core/data/data.service';
import { fakeNotification, type FakeNotification } from '../../../../../test-helpers/notification.test-helper';
import { NotificationCardComponent } from './notification-card.component';

describe('NotificationCardComponent (NT-4)', () => {
  let fixture: ComponentFixture<NotificationCardComponent>;
  let update: BehaviorSubject<unknown>;
  let object: BehaviorSubject<unknown>;
  const data = { readPath: vi.fn(() => update), readObject: vi.fn(() => object), getPathUnitType: (path: string) => path.endsWith('temperature') ? 'K' : null };
  const reading = (value: unknown, displayName?: string, meta: object = {}, state = 'normal') =>
    ({ data: { value, timestamp: null }, state, staleness: FRESH_STALENESS, meta: { displayName, ...meta } });

  beforeEach(() => {
    vi.clearAllMocks();
    update = new BehaviorSubject<unknown>(reading(null));
    object = new BehaviorSubject<unknown>({});
    TestBed.overrideProvider(AisProcessingService, { useValue: { targets: signal([]), ownShip: signal({}) } });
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
    // The path is not a name.
    expect(text('.where')).toBeUndefined();

    show({ value: { message: 'Port engine above 370' } });
    update.next(reading(380, 'Port engine'));
    fixture.detectChanges();
    expect(text('.where')).toBeUndefined();
  });

  it('has the name of its path as its title when it has no message', () => {
    show({ value: { message: '' } });
    expect(text('.title')).toBe('propulsion.port.temperature');
    expect(text('.where')).toBeUndefined();
  });

  describe('large', () => {
    const showLarge = (change: FakeNotification = {}, vessel = '') => {
      fixture.componentRef.setInput('large', true);
      show({ ...change, value: { message: 'Too hot', ...change.value } }, vessel);
    };
    const next = (value: unknown, displayName?: string, meta?: object, state?: string) => {
      update.next(reading(value, displayName, meta, state));
      fixture.detectChanges();
    };
    const names = (selector: string) => Array.from((fixture.nativeElement as HTMLElement).querySelectorAll(`${selector} dt`)).map(name => name.textContent);

    it('shows the value in the unit of the user, over its zones, with its name', () => {
      showLarge();
      next(373.15, 'Port engine', { units: 'K', zones: [{ state: 'alarm', lower: 368.15 }] }, 'alarm');
      expect(text('zoned-value .label')).toBe('Port engine');
      expect(text('zoned-value .value')).toBe('100°C');
      expect(text('zoned-value .crossed')).toBe('95');
      expect(text('.where')).toBeUndefined();
    });

    it('writes the path of a value without a name in the table of the alarm only', () => {
      showLarge();
      next(380);
      expect(text('zoned-value .value')).toBeDefined();
      expect(text('zoned-value .label')).toBeUndefined();
      expect(names('.alarm')).toContain('Path');
    });

    it('shows On or Off, or a text as it is, without a bar', () => {
      showLarge();
      next(true);
      expect(text('zoned-value .value')).toBe('On');
      next('standby');
      expect(text('zoned-value .value')).toBe('standby');
      expect(fixture.nativeElement.querySelector('zones-bar .bar')).toBeNull();
    });

    it('shows no value that Signal K timed out', () => {
      showLarge();
      update.next({ ...reading(null), staleness: { stale: true, since: new Date(), lastValue: 373 } });
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.content')).toBeNull();
    });

    it('shows the fields of an object, and what came with the notification, in one table', () => {
      showLarge({ value: { data: { cpa: 111 } } });
      object.next({ latitude: reading(45.465), mode: reading('auto'), gone: reading(null) });
      fixture.detectChanges();
      expect(names('.content')).toEqual(['Latitude', 'Mode', 'Cpa']);
      expect(text('.content dd')).toBe("45° 27.90' N");
    });

    it('shows the other vessel, and always the alarm itself', () => {
      showLarge({ context: 'vessels.urn:mrn:imo:mmsi:123456789', value: { location: 'Engine room' } }, 'Blue Heron');
      expect(text('vessel-facts .name')).toBe('Blue Heron');
      expect(text('.place')).toBeUndefined();
      expect(names('.alarm')).toEqual(['Triggered', 'Method', 'Location', 'Path']);
    });

    it('asks for the other size, and says which one', () => {
      const details = vi.fn();
      fixture.componentInstance.details.subscribe(details);
      show({});
      const button = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.details')!;
      expect(button.getAttribute('aria-label')).toBe('Details: Engine hot');
      button.click();
      expect(details).toHaveBeenCalledWith(fixture.nativeElement);
      showLarge();
      expect(button.getAttribute('aria-label')).toBe('Fewer details: Too hot');
    });
  });
});
