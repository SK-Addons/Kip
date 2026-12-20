import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Subject } from 'rxjs';
import { INotification, NotificationsService } from './notifications.service';
import { SoundService } from './sound.service';
import { DataService } from './data.service';

describe('NotificationsService', () => {
  let loops: { name: string; setMuted: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> }[];

  beforeEach(() => {
    loops = [];
    const sound = {
      loop: vi.fn((name: string) => {
        const loop = { name, setMuted: vi.fn(), stop: vi.fn() };
        loops.push(loop);
        return loop;
      })
    };
    TestBed.configureTestingModule({ providers: [{ provide: SoundService, useValue: sound }] });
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

    it('mutes the sound playing, and the next one', () => {
      const service = TestBed.inject(NotificationsService);
      service.playAlarm(1001);

      service.mutePlayer(true);
      service.playAlarm(1003);

      expect(loops[0].setMuted).toHaveBeenLastCalledWith(true);
      expect(loops[1].setMuted).toHaveBeenLastCalledWith(true);
    });
  });

  describe('notification updates', () => {
    // Deltas arrive as JSON: plain strings where server-api types brand them.
    let messages: Subject<{ path: string; value: unknown }>;

    beforeEach(() => {
      messages = new Subject();
      TestBed.overrideProvider(DataService, { useValue: {
        isResetService: () => new Subject<boolean>(),
        getNotificationMsgObservable: () => messages.asObservable(),
        getNotificationMetaObservable: () => new Subject().asObservable()
      } });
    });

    const alarm = {
      state: 'alarm', method: ['visual', 'sound'], message: 'High temp', timestamp: '2026-12-20T10:00:00.000Z',
      id: 'a987be59-d26f-46db-afeb-83987b837a8f', location: 'Engine Room',
      status: { silenced: false, acknowledged: false, canSilence: true, canAcknowledge: true, canClear: false }
    };

    it('follows a status change made by another client, and keeps id and location', () => {
      const service = TestBed.inject(NotificationsService);
      let latest: INotification[] = [];
      service.observeNotifications().subscribe(list => latest = list);

      messages.next({ path: 'notifications.engine.temp', value: alarm });
      messages.next({ path: 'notifications.engine.temp', value: { ...alarm, status: { ...alarm.status, acknowledged: true } } });

      expect(latest[0].value?.status?.acknowledged).toBe(true);
      expect(latest[0].value?.id).toBe(alarm.id);
      expect(latest[0].value?.location).toBe('Engine Room');
    });

    it('ignores a value on a notification path that is not a notification', () => {
      const service = TestBed.inject(NotificationsService);
      let latest: INotification[] = [];
      service.observeNotifications().subscribe(list => latest = list);

      messages.next({ path: 'notifications.engine.temp', value: 42 });

      expect(latest).toEqual([]);
    });
  });
});
