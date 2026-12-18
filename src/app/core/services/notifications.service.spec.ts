import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NotificationsService } from './notifications.service';
import { SoundService } from './sound.service';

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
});
