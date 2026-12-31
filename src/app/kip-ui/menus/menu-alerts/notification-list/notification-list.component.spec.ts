import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InputInUseService } from '../../../../core/input/input-in-use.service';
import { ConfigService } from '../../../../core/config/config.service';
import { AisProcessingService } from '../../../../core/data/ais-processing.service';
import { EmergenciesService } from '../../../../core/notifications/emergencies.service';
import { NotificationsService, type INotification } from '../../../../core/notifications/notifications.service';
import { NotificationsApiClientService } from '../../../../core/notifications/notifications-api-client.service';
import { AuthenticationService } from '../../../../core/session/authentication.service';
import { SidebarsService } from '../../../../core/ui/sidebars.service';
import { fakeConfigService } from '../../../../../test-helpers/config.test-helper';
import { fakeEmergency, fakeNotification, NOTIFICATION_STATUS, NO_SITUATION } from '../../../../../test-helpers/notification.test-helper';
import { NotificationListComponent } from './notification-list.component';

const HERON = 'vessels.urn:mrn:imo:mmsi:316000002';

describe('NotificationListComponent', () => {
  let fixture: ComponentFixture<NotificationListComponent>;
  const shown = signal<INotification[]>([]);
  const canWrite = signal(true);
  const phoneUpright = signal(false);
  const silence = vi.fn(() => Promise.resolve({ ok: true as const, statusCode: 200, data: null }));

  beforeEach(() => {
    silence.mockClear();
    canWrite.set(true);
    shown.set([]);
    TestBed.overrideProvider(NotificationsService, { useValue: { shown } });
    TestBed.overrideProvider(AisProcessingService, { useValue: { targets: signal([{ context: HERON, name: 'Blue Heron', type: 'vessel', ais: {} }]), ownShip: signal({}) } });
    // As the real one: in the order they came.
    const emergencies = computed(() => shown().filter(({ value }) => value.state === 'emergency').map(item => fakeEmergency({ item })));
    TestBed.overrideProvider(EmergenciesService, { useValue: { emergencies, ownSituation: signal(NO_SITUATION) } });
    phoneUpright.set(false);
    TestBed.configureTestingModule({ providers: [
      { provide: SidebarsService, useValue: { phoneUpright } },
      { provide: ConfigService, useValue: fakeConfigService() },
      { provide: AuthenticationService, useValue: { canWrite } },
      { provide: NotificationsApiClientService, useValue: { silence } }
    ] });
    fixture = TestBed.createComponent(NotificationListComponent);
    fixture.componentRef.setInput('emptyText', { title: 'No active alerts' });
    fixture.componentRef.setInput('sort', 'severity');
  });

  const show = (...items: INotification[]): HTMLElement => {
    shown.set(items);
    fixture.detectChanges();
    return fixture.nativeElement;
  };
  const texts = (selector: string) => Array.from((fixture.nativeElement as HTMLElement).querySelectorAll(selector)).map(element => element.textContent!.trim());
  const own = (message: string, value: object = {}) => fakeNotification({ path: `notifications.${message}`, value: { message, id: message, ...value } });
  const silenceAll = () => (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.silence-all');

  it('says that there is nothing', () => {
    show();
    expect(texts('.empty')).toEqual(['No active alerts']);
    show(own('engine'));
    expect(texts('.empty')).toEqual([]);
  });

  it('shows the emergencies, ours, then those of the other vessels under their title, each with its vessel', () => {
    show({ ...own('gearbox'), context: HERON }, own('engine'), own('fire', { state: 'emergency' }));
    expect(texts('.heading, .title')).toEqual(['Fire', 'engine', 'gearbox']);
    expect(texts('.vessels')).toEqual([expect.stringContaining('Other vessels')]);
    expect(texts('.where')).toEqual(['Blue Heron']);
  });

  it('tells the screen readers what a new emergency is, and of which vessel', () => {
    show({ ...own('sinking', { state: 'emergency', message: '' }), context: HERON }, own('fire', { state: 'emergency', message: '' }));
    expect(texts('[aria-live] span')).toEqual(['Emergency: Fire.', 'Emergency: Sinking, Blue Heron.']);
  });

  it('puts the groups under their titles', () => {
    fixture.componentRef.setInput('sort', 'group');
    show(own('engine', { location: 'Engine room' }), { ...own('gearbox'), context: HERON });
    expect(texts('.group')).toEqual(['Engine room', 'Blue Heron']);
  });

  it('silences all that sounds on our boat, and nothing else', () => {
    show(
      own('engine'), own('battery'), own('quiet', { method: ['visual'] }), own('done', { method: [], status: { ...NOTIFICATION_STATUS, acknowledged: true } }),
      own('fire', { state: 'emergency' }), { ...own('gearbox'), context: HERON }
    );
    silenceAll()!.click();
    expect(silence.mock.calls).toEqual([['engine'], ['battery']]);
  });

  it('disables Silence all when nothing sounds, or for a session that cannot write', () => {
    show(own('quiet', { method: ['visual'] }));
    expect(silenceAll()!.disabled).toBe(true);
    show(own('engine'));
    expect(silenceAll()!.disabled).toBe(false);
    canWrite.set(false);
    fixture.detectChanges();
    expect(silenceAll()!.disabled).toBe(true);
    show({ ...own('gearbox'), context: HERON });
    expect(silenceAll()).toBeNull();
  });

  const details = (index: number) => {
    (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('.details')[index].click();
    fixture.detectChanges();
  };
  const large = () => Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.large :is(.heading, .title)')).map(title => title.textContent);

  it('makes all the cards large with the panel, and small again', () => {
    show(own('engine'), own('battery'), own('fire', { state: 'emergency' }));
    details(1);
    expect(fixture.componentInstance.wide()).toBe(true);
    expect(large()).toHaveLength(3);
    details(0);
    expect(fixture.componentInstance.wide()).toBe(false);
    expect(large()).toEqual([]);
  });

  it('opens one card at a time, in place, on a phone held upright', () => {
    phoneUpright.set(true);
    show(own('battery'), own('engine'), own('fire', { state: 'emergency' }));
    details(0);
    expect(large()).toEqual(['Fire']);
    details(1);
    expect(large()).toEqual(['battery']);
    details(1);
    expect(large()).toEqual([]);
    expect(fixture.componentInstance.wide()).toBe(false);
  });

  describe('the emergencies in the wide panel', () => {
    /** As the browser would measure them. */
    const measure = (room: number, urgent: number) => {
      const observed: (() => void)[] = [];
      vi.stubGlobal('ResizeObserver', class { constructor(callback: () => void) { observed.push(callback); } observe() { /* called by measure() */ } disconnect() { /* nothing to free */ } });
      fixture = TestBed.createComponent(NotificationListComponent);
      fixture.componentRef.setInput('emptyText', { title: 'No active alerts' });
      fixture.componentRef.setInput('sort', 'severity');
      fixture.componentRef.setInput('wide', true);
      return (...items: INotification[]) => {
        show(...items);
        vi.spyOn(fixture.nativeElement, 'clientHeight', 'get').mockReturnValue(room);
        vi.spyOn(fixture.nativeElement.querySelector('.emergencies'), 'offsetHeight', 'get').mockReturnValue(urgent);
        observed.forEach(callback => callback());
        fixture.detectChanges();
        return fixture.nativeElement.querySelector('.pinned') !== null;
      };
    };
    const fire = own('fire', { state: 'emergency' });

    afterEach(() => vi.unstubAllGlobals());

    it('stay in place while the list scrolls, when they fit with some of the list', () => {
      expect(measure(600, 400)(fire, own('engine'))).toBe(true);
      expect(measure(600, 500)(fire, own('engine'))).toBe(false);
      expect(measure(600, 500)(fire)).toBe(true);
    });

    it('do not hide the card that was touched, nor what takes the keyboard focus', () => {
      const pinned = measure(600, 400);
      pinned(fire, own('engine'));
      const host: HTMLElement = fixture.nativeElement;
      expect(host.style.scrollPaddingTop).toBe('400px');

      // Narrow, then wide again by the card of the engine, 146px under the top of the list.
      details(1);
      host.scrollTop = 500;
      vi.spyOn(host.querySelector('notification-card')!, 'getBoundingClientRect').mockReturnValue({ top: 146 } as DOMRect);
      details(1);
      TestBed.tick();
      expect(host.scrollTop).toBe(500 - (400 - 146));
    });

    it('scroll with the list in the narrow panel', () => {
      const pinned = measure(600, 400);
      fixture.componentRef.setInput('wide', false);
      expect(pinned(fire, own('engine'))).toBe(false);
    });
  });

  describe('the keyboard focus', () => {
    const touch = signal(false);
    const card = (message: string) => Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('notification-card, emergency-card')).find(element => element.textContent!.includes(message))!;
    const update = (...items: INotification[]) => {
      show(...items);
      TestBed.tick();
    };
    const [engine, battery, water] = [own('engine'), own('battery'), own('water')];

    beforeEach(() => {
      touch.set(false);
      vi.spyOn(TestBed.inject(InputInUseService), 'isTouch').mockImplementation(touch);
      document.body.append(fixture.nativeElement);
    });

    it('starts on the first card, not on one of its buttons', () => {
      update(engine, own('fire', { state: 'emergency' }));
      const marked = (fixture.nativeElement as HTMLElement).querySelectorAll('[cdkFocusInitial]');
      expect(Array.from(marked).map(element => element.localName)).toEqual(['emergency-card']);
      update(engine);
      expect(card('engine').hasAttribute('cdkFocusInitial')).toBe(true);
    });

    it('goes to the next card when its own goes, else to the one before, else to the list', () => {
      // In the order of their paths.
      update(battery, engine, water);
      card('engine').querySelector('button')!.focus();
      update(battery, water);
      expect(document.activeElement).toBe(card('water'));
      update(battery);
      expect(document.activeElement).toBe(card('battery'));
      update();
      expect(document.activeElement).toBe(fixture.nativeElement);
    });

    it('stays on the same button when its card moves', () => {
      update(battery, engine);
      const button = card('engine').querySelector('button')!;
      button.focus();
      update(battery, own('engine', { state: 'alarm' }), water);
      expect(document.activeElement).toBe(button);
      const last = card('battery').querySelector('button')!;
      last.focus();
      update(own('battery', { state: 'alarm' }), own('engine', { state: 'warn' }));
      expect(document.activeElement).toBe(last);
    });

    it('goes from Silence all, once it has nothing left, to the last card above it', () => {
      update(engine, { ...own('gearbox'), context: HERON });
      silenceAll()!.focus();
      update(own('engine', { method: ['visual'] }), { ...own('gearbox'), context: HERON });
      expect(document.activeElement).toBe(card('engine'));
    });

    it('does not move for what is not in the list, nor after a touch', () => {
      update(battery, engine);
      update(engine);
      expect(document.activeElement).toBe(document.body);
      touch.set(true);
      card('engine').querySelector('button')!.focus();
      update(battery);
      expect(document.activeElement).toBe(document.body);
    });
  });

  it('keeps the durations up to date', () => {
    vi.useFakeTimers({ now: Date.parse('2026-01-01T00:05:00.000Z') });
    try {
      fixture = TestBed.createComponent(NotificationListComponent);
      fixture.componentRef.setInput('emptyText', { title: 'No active alerts' });
      fixture.componentRef.setInput('sort', 'severity');
      show(own('engine'));
      expect(texts('.duration')).toEqual(['5 min']);
      vi.advanceTimersByTime(60_000);
      fixture.detectChanges();
      expect(texts('.duration')).toEqual(['6 min']);
    } finally {
      vi.useRealTimers();
    }
  });
});
