import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeConfigService, IFakeConfigService } from '../../../test-helpers/config.test-helper';
import { ScreenService } from '../platform/screen.service';
import { SoundService } from '../platform/sound.service';
import { ConfigService } from './config.service';
import { LocalConfigService } from './local-config.service';
import { SettingsSyncService } from './settings-sync.service';

describe('SettingsSyncService', () => {
  let config: IFakeConfigService;
  let sound: { applySettings: ReturnType<typeof vi.fn> };
  let localConfig: { setLightTheme: ReturnType<typeof vi.fn> };
  let screen: { setWakeLockDisabled: ReturnType<typeof vi.fn> };

  const setSound = (changes: { disableSound?: boolean; muteApp?: boolean }) => {
    const current = config.settings.notificationConfig();
    config.setSettings({ notificationConfig: { ...current, sound: { ...current.sound, ...changes } } });
  };

  beforeEach(() => {
    config = fakeConfigService({ wakeLockDisabled: false });
    sound = { applySettings: vi.fn() };
    screen = { setWakeLockDisabled: vi.fn() };
    localConfig = { setLightTheme: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: ConfigService, useValue: config },
        { provide: SoundService, useValue: sound },
        { provide: ScreenService, useValue: screen },
        { provide: LocalConfigService, useValue: localConfig }
      ]
    });
    TestBed.inject(SettingsSyncService);
  });

  it('hands the settings at once when it is created, before the services act on a default', () => {
    expect(sound.applySettings).toHaveBeenCalledOnce();
    expect(screen.setWakeLockDisabled).toHaveBeenCalledExactlyOnceWith(false);
  });

  it('hands the sound settings to the sounds, as plain values, and follows their changes', () => {
    setSound({ disableSound: false, muteApp: false });
    TestBed.tick();
    expect(sound.applySettings).toHaveBeenLastCalledWith({ disableSound: false, muteApp: false });

    setSound({ muteApp: true });
    TestBed.tick();
    expect(sound.applySettings).toHaveBeenLastCalledWith({ disableSound: false, muteApp: true });
  });

  it('hands the wake lock setting to the screen, and follows its changes', () => {
    TestBed.tick();
    expect(screen.setWakeLockDisabled).toHaveBeenLastCalledWith(false);

    config.setSettings({ wakeLockDisabled: true });
    TestBed.tick();
    expect(screen.setWakeLockDisabled).toHaveBeenLastCalledWith(true);
  });

  it('keeps the theme on this device for the next startup, and follows its changes', () => {
    config.setSettings({ themeName: 'light-theme' });
    TestBed.tick();
    expect(localConfig.setLightTheme).toHaveBeenLastCalledWith(true);

    config.setSettings({ themeName: '' });
    TestBed.tick();
    expect(localConfig.setLightTheme).toHaveBeenLastCalledWith(false);
  });
});
