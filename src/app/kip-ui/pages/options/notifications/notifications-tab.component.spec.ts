import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { NotificationsTabComponent } from './notifications-tab.component';
import { ConfigService } from '../../../../core/config/config.service';
import type { INotificationConfig } from '../../../../core/interfaces/app-settings.interfaces';
import { fakeConfigService, type IFakeConfigService } from '../../../../../test-helpers/config.test-helper';

describe('NotificationsTabComponent', () => {
  let fixture: ComponentFixture<NotificationsTabComponent>;
  let config: IFakeConfigService;
  const element = () => fixture.nativeElement as HTMLElement;
  const switchNamed = (label: string) => ([...element().querySelectorAll('mat-slide-toggle')] as HTMLElement[])
    .find(toggle => toggle.textContent?.trim().startsWith(label))!
    .querySelector('button[role="switch"]') as HTMLButtonElement;

  async function open(changes: (config: INotificationConfig) => INotificationConfig = config => config) {
    config = fakeConfigService();
    config.setSettings({ notificationConfig: changes(config.settings.notificationConfig()) });
    config.setSettings.mockClear();
    TestBed.configureTestingModule({ providers: [{ provide: ConfigService, useValue: config }] });
    fixture = TestBed.createComponent(NotificationsTabComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  const shown = (config: INotificationConfig): INotificationConfig =>
    ({ ...config, disableNotifications: false, sound: { ...config.sound, disableSound: false, muteWarn: false } });

  beforeEach(() => TestBed.resetTestingModule());

  it('saves a notification sound turned off as its mute, keeping the other settings', async () => {
    await open(shown);
    const before = config.settings.notificationConfig();

    switchNamed('Warn').click();
    await fixture.whenStable();

    expect(config.setSettings).toHaveBeenCalledExactlyOnceWith({
      notificationConfig: { ...before, sound: { ...before.sound, muteApp: !!before.sound.muteApp, muteWarn: true } }
    });
  });

  it('saves which states show as soon as one is changed', async () => {
    await open(shown);
    const before = config.settings.notificationConfig();

    switchNamed('Show Nominal').click();
    await fixture.whenStable();

    expect(config.settings.notificationConfig().devices.showNominalState).toBe(!before.devices.showNominalState);
  });

  it('turned off, saves notifications disabled and greys their states and their sounds', async () => {
    await open(shown);

    switchNamed('Show notifications').click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(config.settings.notificationConfig().disableNotifications).toBe(true);
    expect(switchNamed('Show Normal').disabled).toBe(true);
    expect(switchNamed('Alert').disabled).toBe(true);
    expect(switchNamed('System sounds').disabled).toBe(false);
  });

  it('with sounds off, greys the system and the notification sounds; the states stay usable', async () => {
    await open(shown);

    switchNamed('Play sounds').click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(config.settings.notificationConfig().sound.disableSound).toBe(true);
    expect(switchNamed('System sounds').disabled).toBe(true);
    expect(switchNamed('Emergency').disabled).toBe(true);
    expect(switchNamed('Show Normal').disabled).toBe(false);
  });
});
