import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { NotificationsTabComponent } from './notifications-tab.component';
import { ConfigService } from '../../../../core/config/config.service';
import { fakeConfigService, type IFakeConfigService } from '../../../../../test-helpers/config.test-helper';

const LABELS = ['Disable emergencies', 'Mute emergency sounds', 'Disable notifications', 'Alert', 'Warn', 'Alarm', 'Mute sound effects'];

describe('NotificationsTabComponent', () => {
  let fixture: ComponentFixture<NotificationsTabComponent>;
  let config: IFakeConfigService;
  const element = () => fixture.nativeElement as HTMLElement;
  const switchNamed = (label: string) => ([...element().querySelectorAll('mat-slide-toggle')] as HTMLElement[])
    .find(toggle => toggle.textContent?.trim().startsWith(label))!
    .querySelector('button[role="switch"]') as HTMLButtonElement;

  beforeEach(async () => {
    config = fakeConfigService();
    TestBed.configureTestingModule({ providers: [{ provide: ConfigService, useValue: config }] });
    fixture = TestBed.createComponent(NotificationsTabComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  const press = async (label: string): Promise<void> => {
    switchNamed(label).click();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const greyed = (): string[] => LABELS.filter(label => switchNamed(label).disabled);

  it('has every switch off: nothing is disabled nor muted', () => {
    expect(LABELS.map(label => switchNamed(label).getAttribute('aria-checked'))).toEqual(LABELS.map(() => 'false'));
    expect(greyed()).toEqual([]);
  });

  it.each([
    ['Mute emergency sounds', 'muteEmergency'], ['Alert', 'muteAlert'], ['Warn', 'muteWarn'], ['Alarm', 'muteAlarm'], ['Mute sound effects', 'muteApp']
  ])('saves %s at once, keeping the other settings', async (label, key) => {
    const before = config.settings.notificationConfig();
    await press(label);
    expect(config.setSettings).toHaveBeenCalledExactlyOnceWith({ notificationConfig: { ...before, sound: { ...before.sound, [key]: true } } });
  });

  it('NT-1 disabling the notifications greys their sounds, and leaves the emergencies as they are', async () => {
    const before = config.settings.notificationConfig();
    await press('Disable notifications');
    expect(config.settings.notificationConfig()).toEqual({ ...before, disableNotifications: true });
    expect(greyed()).toEqual(['Alert', 'Warn', 'Alarm']);
  });

  it('NT-1 disabling the emergencies greys their sound only', async () => {
    const before = config.settings.notificationConfig();
    await press('Disable emergencies');
    expect(config.settings.notificationConfig()).toEqual({ ...before, disableEmergencies: true });
    expect(greyed()).toEqual(['Mute emergency sounds']);
  });
});
