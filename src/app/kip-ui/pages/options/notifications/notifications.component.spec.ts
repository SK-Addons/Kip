import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { SettingsNotificationsComponent } from './notifications.component';
import { ConfigService } from '../../../../core/config/config.service';
import { fakeConfigService, IFakeConfigService } from '../../../../../test-helpers/config.test-helper';

describe('SettingsNotificationsComponent', () => {
  let fixture: ComponentFixture<SettingsNotificationsComponent>;
  let config: IFakeConfigService;
  const element = () => fixture.nativeElement as HTMLElement;
  const control = (selector: string, label: string) => ([...element().querySelectorAll(selector)] as HTMLElement[])
    .find(item => item.textContent?.includes(label))!
    .querySelector('button, input') as HTMLElement;

  beforeEach(async () => {
    config = fakeConfigService();
    await TestBed.configureTestingModule({
      imports: [SettingsNotificationsComponent],
      providers: [{ provide: ConfigService, useValue: config }]
    })
      .compileComponents();
    fixture = TestBed.createComponent(SettingsNotificationsComponent);
    fixture.detectChanges();
    await fixture.whenStable(); // ngModel applies the values asynchronously
  });

  it('saves a sound setting as soon as it is changed, keeping the others', () => {
    const before = config.settings.notificationConfig();

    control('mat-slide-toggle', 'Warn').click();

    expect(config.setSettings).toHaveBeenCalledWith({
      notificationConfig: { ...before, sound: { ...before.sound, muteWarn: !before.sound.muteWarn } }
    });
  });

  it('saves which states show as soon as one is changed', () => {
    const before = config.settings.notificationConfig();

    control('mat-slide-toggle', 'Nominal').click();

    expect(config.setSettings).toHaveBeenCalledWith({
      notificationConfig: { ...before, devices: { ...before.devices, showNominalState: !before.devices.showNominalState } }
    });
  });

  it('saves notifications turned off, and greys their panels', async () => {
    config.setSettings({ notificationConfig: { ...config.settings.notificationConfig(), disableNotifications: false } });
    fixture.detectChanges();
    await fixture.whenStable();

    control('mat-slide-toggle', 'Disable notifications').click();
    fixture.detectChanges();

    expect(config.settings.notificationConfig().disableNotifications).toBe(true);
    expect(element().querySelector('mat-expansion-panel-header')?.getAttribute('aria-disabled')).toBe('true');
  });

  it('greys Audio, and closes it, when all sounds are turned off; States stay usable', async () => {
    const before = config.settings.notificationConfig();
    config.setSettings({ notificationConfig: { ...before, disableNotifications: false, sound: { ...before.sound, disableSound: false } } });
    fixture.detectChanges();
    await fixture.whenStable();
    const [states, audio] = [...element().querySelectorAll('mat-expansion-panel-header')];
    (audio as HTMLElement).click();
    fixture.detectChanges();
    expect(fixture.componentInstance.soundPanel()?.expanded).toBe(true);

    control('mat-slide-toggle', 'Turn off all sounds').click();
    fixture.detectChanges();

    expect(audio.getAttribute('aria-disabled')).toBe('true');
    expect(fixture.componentInstance.soundPanel()?.expanded).toBe(false);
    expect(states.getAttribute('aria-disabled')).toBe('false');
  });
});
