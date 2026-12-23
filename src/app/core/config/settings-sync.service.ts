import { effect, inject, Service, untracked } from '@angular/core';
import { ScreenService } from '../platform/screen.service';
import { SoundService } from '../platform/sound.service';
import { ConfigService } from './config.service';

/**
 * Hands the user's settings to the services that outlive the user's session: the sounds and the screen. Those
 * services get plain values, never a signal of the configuration, so they keep nothing of a session that ends.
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
    const applySound = (): void => {
      const { disableSound, muteApp } = settings.notificationConfig().sound;
      untracked(() => sound.applySettings({ disableSound, muteApp }));
    };
    const applyWakeLock = (): void => {
      const disabled = settings.wakeLockDisabled();
      untracked(() => screen.setWakeLockDisabled(disabled));
    };
    // Now, before the services' own effects first run: the screen never acts on a default setting.
    applySound();
    applyWakeLock();
    effect(applySound);
    effect(applyWakeLock);
  }
}
