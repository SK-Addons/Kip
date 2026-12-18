import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NotificationsService } from './notifications.service';
import { UserActivationService } from './user-activation.service';

describe('NotificationsService', () => {
  beforeEach(() => TestBed.configureTestingModule({}));

  it('should be created', () => {
    const service: NotificationsService = TestBed.inject(NotificationsService);
    expect(service).toBeTruthy();
  });

  describe('when the browser blocks the alarm sound', () => {
    let blocked: boolean;
    let playing: Set<HTMLMediaElement>;

    beforeEach(() => {
      blocked = true;
      playing = new Set();
      vi.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockImplementation(function (this: HTMLMediaElement) {
        return !playing.has(this);
      });
      vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function (this: HTMLMediaElement) {
        if (blocked) return Promise.reject(new DOMException('Blocked', 'NotAllowedError'));
        playing.add(this);
        return Promise.resolve();
      });
      vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function (this: HTMLMediaElement) {
        playing.delete(this);
      });
      vi.spyOn(console, 'debug').mockImplementation(() => undefined);
    });

    afterEach(() => vi.restoreAllMocks());

    const touch = () => document.body.dispatchEvent(new Event('pointerup', { bubbles: true }));

    it('asks the user to touch the screen, and plays the alarm at the touch', async () => {
      const service = TestBed.inject(NotificationsService);
      const activation = TestBed.inject(UserActivationService);

      service.playAlarm(1003);
      await vi.waitFor(() => expect(activation.waiting()).toEqual(['sound']));

      blocked = false;
      touch();

      expect(playing.size).toBe(1);
    });

    it('does not ask again when the browser still refuses during the touch', async () => {
      const service = TestBed.inject(NotificationsService);
      const activation = TestBed.inject(UserActivationService);
      service.playAlarm(1003);
      await vi.waitFor(() => expect(activation.waiting()).toEqual(['sound']));

      touch();
      await new Promise(resolve => setTimeout(resolve));

      expect(activation.waiting()).toEqual([]);
    });

    it('plays nothing at the touch once the alarm stopped', async () => {
      const service = TestBed.inject(NotificationsService);
      const activation = TestBed.inject(UserActivationService);
      service.playAlarm(1003);
      await vi.waitFor(() => expect(activation.waiting()).toEqual(['sound']));
      service.playAlarm(1000);

      blocked = false;
      touch();

      expect(playing.size).toBe(0);
    });
  });
});
