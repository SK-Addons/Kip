import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NEVER, Subject } from 'rxjs';
import { NotificationsService } from './notifications.service';
import { SoundService } from '../platform/sound.service';
import { DataService } from '../data/data.service';
import { SignalKDeltaService } from '../signalk/signalk-delta.service';
import { ConfigService } from '../config/config.service';
import { changeNotificationConfig, fakeConfigService, type IFakeConfigService } from '../../../test-helpers/config.test-helper';
import { SignalKSubscriptionService, type TSignalKSubscription } from '../signalk/signalk-subscription.service';

describe('NotificationsService', () => {
  const subscription = signal<TSignalKSubscription>('all');
  let loops: { name: string; stop: ReturnType<typeof vi.fn> }[];

  beforeEach(() => {
    loops = [];
    subscription.set('all');
    const sound = {
      loop: vi.fn((name: string) => {
        const loop = { name, stop: vi.fn() };
        loops.push(loop);
        return loop;
      })
    };
    TestBed.configureTestingModule({ providers: [
      { provide: SoundService, useValue: sound },
      { provide: SignalKSubscriptionService, useValue: { subscription } }
    ] });
  });

  it('should be created', () => {
    const service: NotificationsService = TestBed.inject(NotificationsService);
    expect(service).toBeTruthy();
  });

  describe('alarm sound', () => {
    it('loops the sound of the alarm track once, and stops it for silence', () => {
      const service = TestBed.inject(NotificationsService);

      service.playAlarm(1003);
      service.playAlarm(1003);
      expect(loops.map(loop => loop.name)).toEqual(['alarm']);

      service.playAlarm(1000);
      expect(loops[0].stop).toHaveBeenCalledOnce();
    });

    it('stops the sound playing when the track changes', () => {
      const service = TestBed.inject(NotificationsService);

      service.playAlarm(1002);
      service.playAlarm(1004);

      expect(loops.map(loop => loop.name)).toEqual(['warn', 'emergency']);
      expect(loops[0].stop).toHaveBeenCalledOnce();
      expect(loops[1].stop).not.toHaveBeenCalled();
    });
  });

  describe('notification updates', () => {
    // Deltas arrive as JSON: plain strings where server-api types brand them.
    let messages: Subject<{ context: string; path: string; value: unknown; timestamp?: string; replayed?: boolean }>;

    beforeEach(() => {
      messages = new Subject();
      TestBed.overrideProvider(DataService, { useValue: {
        observePathUpdates: () => NEVER
      } });
      TestBed.overrideProvider(SignalKDeltaService, { useValue: { subscribeNotificationsUpdates: () => messages.asObservable() } });
    });

    const alarm = {
      state: 'alarm', method: ['visual', 'sound'], message: 'High temp',
      id: 'a987be59-d26f-46db-afeb-83987b837a8f', location: 'Engine Room',
      status: { silenced: false, acknowledged: false, canSilence: true, canAcknowledge: true, canClear: false }
    };

    it('follows a status change made by another client, and keeps id and location', () => {
      const service = TestBed.inject(NotificationsService);
      const latest = service.notifications;

      messages.next({ context: 'self', path: 'notifications.engine.temp', value: alarm });
      messages.next({ context: 'self', path: 'notifications.engine.temp', value: { ...alarm, status: { ...alarm.status, acknowledged: true } } });

      expect(latest()[0].value.status?.acknowledged).toBe(true);
      expect(latest()[0].value.id).toBe(alarm.id);
      expect(latest()[0].value.location).toBe('Engine Room');
    });

    it('keeps the notifications of two vessels apart when they have the same path', () => {
      const service = TestBed.inject(NotificationsService);
      const latest = service.notifications;
      const other = 'vessels.urn:mrn:imo:mmsi:123456789';

      messages.next({ context: 'self', path: 'notifications.mob', value: alarm });
      messages.next({ context: other, path: 'notifications.mob', value: { ...alarm, message: 'Theirs' } });
      expect(latest().map(item => [item.context, item.value.message])).toEqual([['self', 'High temp'], [other, 'Theirs']]);

      messages.next({ context: other, path: 'notifications.mob', value: null });
      expect(latest().map(item => item.value.message)).toEqual(['High temp']);
    });

    it('forgets the notifications of other vessels once KIP no longer receives them', () => {
      const service = TestBed.inject(NotificationsService);
      const latest = service.notifications;
      messages.next({ context: 'self', path: 'notifications.engine.temp', value: { ...alarm, method: ['visual'] } });
      messages.next({ context: 'vessels.urn:mrn:imo:mmsi:123456789', path: 'notifications.mob', value: { ...alarm, state: 'emergency' } });
      expect(loops).toHaveLength(1);

      subscription.set('self');
      TestBed.tick();

      expect(latest().map(item => item.path)).toEqual(['notifications.engine.temp']);
      expect(loops[0].stop).toHaveBeenCalledOnce();
    });

    describe('since when', () => {
      const send = (value: object | null, timestamp?: string) => messages.next({ context: 'self', path: 'notifications.engine.temp', value, timestamp });
      const [T1, T2, T3] = ['2026-12-20T10:00:00.000Z', '2026-12-20T10:05:00.000Z', '2026-12-20T10:10:00.000Z'];

      it('keeps the time of the message that changed the state', () => {
        const service = TestBed.inject(NotificationsService);

        send(alarm, T1);
        send({ ...alarm, message: 'Hotter' }, T2);
        expect(service.notifications()[0].since).toBe(T1);

        send({ ...alarm, state: 'emergency' }, T2);
        expect(service.notifications()[0].since).toBe(T2);

        send(null, T2);
        send({ ...alarm, state: 'emergency' }, T3);
        expect(service.notifications()[0].since).toBe(T3);
      });

      it('prefers the time it was raised, unless it is no date', () => {
        const service = TestBed.inject(NotificationsService);

        send({ ...alarm, createdAt: T1 }, T2);
        expect(service.notifications()[0].since).toBe(T1);

        send({ ...alarm, state: 'warn', createdAt: 'yesterday' }, T3);
        expect(service.notifications()[0].since).toBe(T3);
      });

      it('starts again when it rises to a higher level, not when it falls', () => {
        const service = TestBed.inject(NotificationsService);
        const raised = { ...alarm, createdAt: T1 };

        send({ ...raised, state: 'warn' }, T1);
        send(raised, T2);
        expect(service.notifications()[0].since).toBe(T2);
        send({ ...raised, message: 'Hotter' }, T3);
        expect(service.notifications()[0].since).toBe(T2);

        send({ ...raised, state: 'warn' }, T3);
        expect(service.notifications()[0].since).toBe(T1);
      });

      it('says whether KIP was there when it came to its state', () => {
        const service = TestBed.inject(NotificationsService);
        const receive = (state: string, timestamp: string, replayed: boolean) =>
          messages.next({ context: 'self', path: 'notifications.engine.temp', value: { ...alarm, state }, timestamp, replayed });
        const live = () => service.notifications()[0].live;
        receive('warn', T1, true);
        expect(live()).toBe(false);
        receive('warn', T2, false);
        expect(live()).toBe(false);
        receive('alarm', T2, false);
        expect(live()).toBe(true);
        // A new connection: KIP had it already.
        receive('alarm', T3, true);
        expect(live()).toBe(true);
      });

      it('takes the new time when it is raised again', () => {
        const service = TestBed.inject(NotificationsService);

        send({ ...alarm, createdAt: T1 }, T1);
        send({ ...alarm, createdAt: T2 }, T3);
        expect(service.notifications()[0].since).toBe(T2);
      });
    });

    it('takes an acknowledged notification whose method is null', () => {
      const service = TestBed.inject(NotificationsService);
      messages.next({ context: 'self', path: 'notifications.engine.temp', value: { ...alarm, method: null, status: { ...alarm.status, acknowledged: true } } });
      expect(service.shown()).toHaveLength(1);
      expect(service.counted()).toHaveLength(1);
    });

    it('ends an alarm whose end comes without a method, and ignores any other message without one', () => {
      const service = TestBed.inject(NotificationsService);
      const send = (value: object) => messages.next({ context: 'self', path: 'notifications.engine.temp', value });
      send({ state: 'normal', message: '' });
      expect(service.notifications()).toEqual([]);
      send(alarm);
      send({ state: 'warn', message: '' });
      expect(service.shown()[0].value.state).toBe('alarm');
      send({ state: 'normal', message: '' });
      expect(service.shown()).toEqual([]);
      expect(service.counted()).toEqual([]);
    });

    it('takes texts that are no texts, and follows a position that comes later', () => {
      const service = TestBed.inject(NotificationsService);
      const send = (change: object) => messages.next({ context: 'self', path: 'notifications.engine.temp', value: { ...alarm, ...change } });
      send({ message: 42, location: { deck: 1 } });
      expect(service.shown()[0].value).toMatchObject({ message: '42', location: undefined });
      send({ method: 'visual' });
      expect(service.shown()[0].value.method).toEqual(['visual']);

      const position = { latitude: 45, longitude: -73 };
      send({ message: 42, position });
      expect(service.shown()[0].value.position).toEqual(position);
    });

    it('ignores a value on a notification path that is not a notification', () => {
      const service = TestBed.inject(NotificationsService);
      const latest = service.notifications;

      messages.next({ context: 'self', path: 'notifications.engine.temp', value: 42 });

      expect(latest()).toEqual([]);
    });
  });

  describe('settings changes', () => {
    let messages: Subject<{ context: string; path: string; value: unknown; timestamp?: string; source?: string }>;
    let pathUpdates: Subject<{ fullPath: string; kind: string }>;
    let meta: Record<string, object>;
    let config: IFakeConfigService;
    let shown: NotificationsService['shown'];
    let list: NotificationsService['notifications'];
    let counted: NotificationsService['counted'];

    beforeEach(() => {
      messages = new Subject();
      pathUpdates = new Subject();
      meta = {};
      config = fakeConfigService();
      TestBed.overrideProvider(ConfigService, { useValue: config });
      TestBed.overrideProvider(DataService, { useValue: {
        observePathUpdates: () => pathUpdates.asObservable(),
        getPathMeta: (path: string) => meta[path] ?? null
      } });
      TestBed.overrideProvider(SignalKDeltaService, { useValue: { subscribeNotificationsUpdates: () => messages.asObservable() } });
    });

    const change = (changes: Parameters<typeof changeNotificationConfig>[1]): void => {
      changeNotificationConfig(config, changes);
      TestBed.tick();
    };
    const start = (): void => {
      const service = TestBed.inject(NotificationsService);
      ({ notifications: list, counted, shown } = service);
      TestBed.tick();
    };
    const receive = (path: string, state: string): void =>
      messages.next({ context: 'self', path: `notifications.${path}`, value: { state, method: ['visual', 'sound'], message: path } });
    /** The sounds playing now. */
    const playing = (): string[] => loops.filter(loop => loop.stop.mock.calls.length === 0).map(loop => loop.name);

    it('NT-1 disabled, the notifications neither show nor sound, and the emergencies stay', () => {
      start();
      receive('engine', 'alarm');
      change({ disableNotifications: true });
      expect(list()).toEqual([]);
      expect(shown()).toEqual([]);
      expect(playing()).toEqual([]);

      receive('fire', 'emergency');
      expect(shown().map(item => item.path)).toEqual(['notifications.fire']);
      expect(counted()).toHaveLength(1);
      expect(playing()).toEqual(['emergency']);
      // The widgets follow the notifications only.
      expect(list()).toEqual([]);

      receive('fire', 'alarm');
      expect(shown()).toEqual([]);
      expect(playing()).toEqual([]);
      receive('engine', 'emergency');
      expect(shown().map(item => item.path)).toEqual(['notifications.engine']);
    });

    it('NT-1 disabled, the emergencies neither show nor sound, and the notifications stay', () => {
      start();
      receive('engine', 'alarm');
      receive('fire', 'emergency');
      change({ disableEmergencies: true });
      expect(shown().map(item => item.path)).toEqual(['notifications.engine']);
      expect(counted()).toHaveLength(1);
      expect(playing()).toEqual(['alarm']);
      expect(list()).toHaveLength(2);
    });

    it('NT-1 enabled again, shows and sounds at once what is still active', () => {
      start();
      change({ disableEmergencies: true, disableNotifications: true });
      receive('fire', 'emergency');
      receive('engine', 'alarm');
      receive('depth', 'alarm');
      messages.next({ context: 'self', path: 'notifications.depth', value: null });
      expect(shown()).toEqual([]);
      expect(playing()).toEqual([]);

      change({ disableEmergencies: false });
      expect(shown().map(item => item.path)).toEqual(['notifications.fire']);
      expect(playing()).toEqual(['emergency']);
      change({ disableNotifications: false });
      expect(shown().map(item => item.path)).toEqual(['notifications.fire', 'notifications.engine']);
    });

    it('NT-7 mutes the emergencies alone, or all but them', () => {
      start();
      receive('engine', 'alarm');
      receive('fire', 'emergency');
      change({ sound: { muteEmergency: true } });
      expect(playing()).toEqual(['alarm']);
      expect(shown()).toHaveLength(2);

      change({ sound: { muteApp: true, muteAlert: true, muteWarn: true, muteAlarm: true, muteEmergency: false } });
      expect(playing()).toEqual(['emergency']);
      expect(counted()).toHaveLength(2);
    });

    it('plays the loudest level that is not muted', () => {
      start();
      receive('engine', 'alarm');
      receive('depth', 'alert');

      change({ sound: { muteAlarm: true } });
      expect(playing()).toEqual(['alert']);
      expect(counted()).toHaveLength(2);

      change({ sound: { muteAlarm: false } });
      expect(playing()).toEqual(['alarm']);
    });

    it('NT-7 says that an emergency is muted only while one shows', () => {
      start();
      const { emergencyMuted } = TestBed.inject(NotificationsService);
      change({ sound: { muteEmergency: true } });
      receive('engine', 'alarm');
      expect(emergencyMuted()).toBe(false);
      receive('fire', 'emergency');
      expect(emergencyMuted()).toBe(true);
      change({ sound: { muteEmergency: false } });
      expect(emergencyMuted()).toBe(false);
    });

    it('never shows, counts nor sounds the normal and nominal notifications: all is well', () => {
      start();
      ['normal', 'nominal', 'alarm'].forEach(state => receive(state, state));
      expect(shown().map(({ path }) => path)).toEqual(['notifications.alarm']);
      expect(counted()).toHaveLength(1);
      expect(list()).toHaveLength(3);
      expect(playing()).toEqual(['alarm']);
    });

    it('shows a notification whose level Signal K does not define', () => {
      start();
      receive('bilge', 'critical');
      expect(shown()).toHaveLength(1);
      expect(counted()).toHaveLength(1);
    });

    it('sounds a notification without the visual method, and does not show or count it', () => {
      start();
      messages.next({ context: 'self', path: 'notifications.engine', value: { state: 'alarm', method: ['sound'], message: '' } });

      expect(playing()).toEqual(['alarm']);
      expect(shown()).toEqual([]);
      expect(counted()).toHaveLength(0);
    });

    describe('acknowledged', () => {
      const send = (state: string, acknowledged: boolean, method: string[], source?: string): void => messages.next({
        context: 'self', path: 'notifications.engine', source,
        value: { state, method, message: '', id: 'a', status: { silenced: false, acknowledged, canSilence: true, canAcknowledge: true, canClear: false } }
      });

      it.each(['alert', 'warn', 'alarm', 'emergency'])('stays and counts at the level %s, without a sound', state => {
        start();
        send(state, false, ['visual', 'sound']);
        // Signal K empties the method, but for an emergency.
        send(state, true, state === 'emergency' ? ['visual'] : []);

        expect(shown()).toHaveLength(1);
        expect(counted()).toHaveLength(1);
        expect(playing()).toEqual([]);

        // Signal K may leave the status on it.
        send('normal', true, []);
        expect(shown()).toEqual([]);
        expect(counted()).toHaveLength(0);
      });

      it('stays out when it comes from a zone without a method in the metadata', () => {
        start();
        send('alarm', true, [], 'self.notificationhandler');
        expect(shown()).toEqual([]);
      });
    });

    describe('sound cut on this device (NT-7)', () => {
      beforeEach(() => { vi.useFakeTimers(); });
      afterEach(() => { vi.useRealTimers(); });
      const service = (): NotificationsService => TestBed.inject(NotificationsService);

      it('snoozes for five minutes, then sounds again', () => {
        start();
        receive('engine', 'alarm');
        service().setAlarmSound('snooze');
        expect(playing()).toEqual([]);
        expect(service().snoozeLeft()).toBe(300);
        receive('depth', 'alarm');
        expect(playing()).toEqual([]);

        vi.advanceTimersByTime(299_000);
        expect(service().alarmSound()).toBe('snooze');
        expect(service().snoozeLeft()).toBe(1);
        vi.advanceTimersByTime(1_000);
        expect(service().alarmSound()).toBe('on');
        expect(playing()).toEqual(['alarm']);
      });

      it('ends a Snooze for a new emergency, not for one that was there or is acknowledged', () => {
        start();
        receive('fire', 'emergency');
        service().setAlarmSound('snooze');
        receive('fire', 'emergency');
        messages.next({ context: 'self', path: 'notifications.mob', value: { state: 'emergency', method: ['visual'], message: '', status: { acknowledged: true } } });
        TestBed.tick();
        expect(service().alarmSound()).toBe('snooze');

        messages.next({ context: 'vessels.urn:mrn:imo:mmsi:123456789', path: 'notifications.fire', value: { state: 'emergency', method: ['visual', 'sound'], message: '' } });
        expect(service().alarmSound()).toBe('on');
        expect(playing()).toEqual(['emergency']);
      });

      it('ends a Snooze for an emergency raised again, not for one that makes no sound', () => {
        start();
        const mob = (createdAt: string, method: string[]): void =>
          messages.next({ context: 'self', path: 'notifications.mob', value: { state: 'emergency', method, message: '', createdAt } });
        service().setAlarmSound('snooze');
        mob('2026-12-20T10:00:00.000Z', ['visual']);
        expect(service().alarmSound()).toBe('snooze');

        mob('2026-12-20T10:01:00.000Z', ['visual', 'sound']);
        expect(service().alarmSound()).toBe('on');
        service().setAlarmSound('snooze');
        mob('2026-12-20T10:02:00.000Z', ['visual', 'sound']);
        expect(service().alarmSound()).toBe('on');
      });

      it('ends a Snooze on time when the system clock is set back', () => {
        start();
        service().setAlarmSound('snooze');
        vi.setSystemTime(Date.now() - 7_200_000);
        vi.advanceTimersByTime(300_000);
        expect(service().alarmSound()).toBe('on');
      });

      it('stays off for a new emergency, and beyond five minutes, until the user ends it', () => {
        start();
        service().setAlarmSound('off');
        receive('fire', 'emergency');
        vi.advanceTimersByTime(600_000);
        expect(playing()).toEqual([]);
        expect(counted()).toHaveLength(1);

        service().setAlarmSound('on');
        expect(playing()).toEqual(['emergency']);
      });
    });

    describe('from a zone', () => {
      const zone = (state: string, method = ['visual']): void =>
        messages.next({ context: 'self', path: 'notifications.battery.voltage', source: 'self.notificationhandler', value: { state, method, message: '' } });
      const setMeta = (value: object): void => {
        meta['self.battery.voltage'] = value;
        pathUpdates.next({ fullPath: 'self.battery.voltage', kind: 'meta' });
      };

      it.each(['alert', 'warn', 'alarm', 'emergency'])('only colours the gauges when the metadata has no method for %s', state => {
        start();
        setMeta({ zones: [] });
        zone(state);

        expect(list()).toHaveLength(1);
        expect(shown()).toEqual([]);
        expect(counted()).toHaveLength(0);
      });

      it('shows when the metadata has the method of its level, not of another', () => {
        start();
        setMeta({ alarmMethod: ['visual', 'sound'] });
        zone('warn');
        expect(shown()).toEqual([]);

        zone('alarm', ['visual', 'sound']);
        expect(shown()).toHaveLength(1);
        expect(counted()).toHaveLength(1);
        expect(playing()).toEqual(['alarm']);
      });

      it('follows the metadata when it comes after the notification', () => {
        start();
        zone('alarm');
        expect(counted()).toHaveLength(0);

        setMeta({ alarmMethod: ['visual'] });
        expect(counted()).toHaveLength(1);
      });

      it('shows what a device or a plugin raises on the same path, without a method in the metadata', () => {
        start();
        setMeta({ zones: [] });
        zone('alarm');
        messages.next({ context: 'self', path: 'notifications.battery.voltage', source: 'can0.12', value: { state: 'alarm', method: ['visual'], message: '' } });
        expect(shown()).toHaveLength(1);
      });
    });

    it('sounds and counts only the emergencies of other vessels, and lists all their notifications', () => {
      start();
      const other = (state: string) =>
        messages.next({ context: 'vessels.urn:mrn:imo:mmsi:123456789', path: 'notifications.theirs', value: { state, method: ['visual', 'sound'], message: '' } });

      other('alarm');
      expect(list()).toHaveLength(1);
      expect(counted()).toHaveLength(0);
      expect(playing()).toEqual([]);

      other('emergency');
      expect(counted()).toHaveLength(1);
      expect(playing()).toEqual(['emergency']);
    });

    it('plays and stops the sound as the message arrives, without waiting for an effect', () => {
      start();

      receive('engine', 'alarm');
      expect(playing()).toEqual(['alarm']);
      messages.next({ context: 'self', path: 'notifications.engine', value: null });
      expect(playing()).toEqual([]);
    });

    it('goes on with the same sound when a setting that does not concern it changes', () => {
      start();
      receive('engine', 'alarm');

      change({ sound: { muteWarn: true } });

      expect(loops).toHaveLength(1);
      expect(playing()).toEqual(['alarm']);
    });

    it('stops the sound when the session ends', () => {
      start();
      receive('engine', 'alarm');

      TestBed.resetTestingModule();

      expect(playing()).toEqual([]);
    });
  });
});
