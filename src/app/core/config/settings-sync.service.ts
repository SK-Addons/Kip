import { effect, inject, Service, untracked } from '@angular/core';
import { canAlarm } from '../notifications/notification-settings';
import { ScreenService } from '../platform/screen.service';
import { SoundService } from '../platform/sound.service';
import { ConfigService } from './config.service';
import { LocalConfigService } from './local-config.service';

/**
 * Hands the user's settings to the services that outlive the user's session: the sounds, the screen, and this
 * device's settings, which keep the theme for the next startup. Those services get plain values, never a signal of
 * the configuration, so they keep nothing of a session that ends.
 *
 * Created at startup, once the configuration is read; it has no API. The services get the settings at once, before
 * they act on them, then at each change.
 *
 * @example injector.get(SettingsSyncService);
 */
@Service({ autoProvided: false })
export class SettingsSyncService {
  constructor() {
    const settings = inject(ConfigService).settings;
    const sound = inject(SoundService);
    const screen = inject(ScreenService);
    const localConfig = inject(LocalConfigService);
    const applySound = (): void => {
      const config = settings.notificationConfig();
      untracked(() => sound.applySettings({ muteApp: config.sound.muteApp, muteAlarms: !canAlarm(config) }));
    };
    const applyWakeLock = (): void => {
      const disabled = settings.wakeLockDisabled();
      untracked(() => screen.setWakeLockDisabled(disabled));
    };
    const keepTheme = (): void => {
      const light = settings.themeName() === 'light-theme';
      untracked(() => localConfig.setLightTheme(light));
    };
    // Now, before the services' own effects first run: the screen never acts on a default setting.
    applySound();
    applyWakeLock();
    effect(applySound);
    effect(applyWakeLock);
    effect(keepTheme);
  }
}
