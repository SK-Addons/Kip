import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormField } from '@angular/forms/signals';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { beforeEach, describe, expect, it } from 'vitest';
import { ConfigService } from '../../../../core/config/config.service';
import { fakeConfigService, type IFakeConfigService } from '../../../../../test-helpers/config.test-helper';
import { SettingsSectionComponent } from '../shared/settings-section/settings-section.component';
import { SettingsItemComponent } from '../shared/settings-item/settings-item.component';
import { SettingsDependentComponent } from '../shared/settings-dependent/settings-dependent.component';
import { DisplayTabComponent } from './display-tab.component';

// Night mode and Widgets have their own tests: here they show only their place.
@Component({ selector: 'night-mode-settings', template: '' })
class NightModeStub {}
@Component({ selector: 'widgets-settings', template: '' })
class WidgetsStub {}

describe('DisplayTabComponent', () => {
  let fixture: ComponentFixture<DisplayTabComponent>;
  let config: IFakeConfigService;
  const element = () => fixture.nativeElement as HTMLElement;
  const choice = (value: string) => element().querySelector(`mat-button-toggle[value="${value}"] button`) as HTMLButtonElement;
  const switchNamed = (label: string) => [...element().querySelectorAll('mat-slide-toggle')]
    .find(toggle => toggle.textContent?.includes(label))!.querySelector('button[role="switch"]') as HTMLButtonElement;

  beforeEach(async () => {
    config = fakeConfigService({ themeName: '', splitShellEnabled: false, wakeLockDisabled: false });
    TestBed.configureTestingModule({ providers: [{ provide: ConfigService, useValue: config }] });
    TestBed.overrideComponent(DisplayTabComponent, { set: { imports: [
      FormField, MatButtonToggleGroup, MatButtonToggle, MatSlideToggle,
      SettingsSectionComponent, SettingsItemComponent, SettingsDependentComponent, NightModeStub, WidgetsStub
    ] } });
    fixture = TestBed.createComponent(DisplayTabComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('shows Dark first, chosen by default, and saves Light as the theme by day', async () => {
    const choices = [...element().querySelectorAll('settings-section')][0].querySelectorAll('mat-button-toggle');
    expect([...choices].map(choice => choice.textContent?.trim())).toEqual(['Dark', 'Light']);
    expect(choice('dark').getAttribute('aria-checked')).toBe('true');

    choice('light').click();
    await fixture.whenStable();

    expect(config.setSettings).toHaveBeenCalledExactlyOnceWith({ themeName: 'light-theme' });
  });

  it('greys the chart side and the swipe gestures until Chartplotter mode is on', async () => {
    expect(choice('left').disabled).toBe(true);
    expect(switchNamed('Disable swipe gestures').disabled).toBe(true);

    switchNamed('Chartplotter mode').click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(config.setSettings).toHaveBeenCalledExactlyOnceWith({ splitShellEnabled: true });
    expect(choice('left').disabled).toBe(false);
    expect(switchNamed('Disable swipe gestures').disabled).toBe(false);
  });

  it('saves the chart side as soon as it is chosen', async () => {
    config.setSettings({ splitShellEnabled: true });
    fixture.detectChanges();
    await fixture.whenStable();
    config.setSettings.mockClear();

    choice('right').click();
    await fixture.whenStable();

    expect(config.setSettings).toHaveBeenCalledExactlyOnceWith({ splitShellSide: 'right' });
  });

  it('keeps the screen on by default, and turned off, disables the wake lock', async () => {
    expect(switchNamed('Keep the screen on').getAttribute('aria-checked')).toBe('true');

    switchNamed('Keep the screen on').click();
    await fixture.whenStable();

    expect(config.setSettings).toHaveBeenCalledExactlyOnceWith({ wakeLockDisabled: true });
  });

  it('has the single-letter shortcuts on by default, and saves when they are turned off', async () => {
    expect(switchNamed('Single-letter shortcuts').getAttribute('aria-checked')).toBe('true');

    switchNamed('Single-letter shortcuts').click();
    await fixture.whenStable();

    expect(config.setSettings).toHaveBeenCalledExactlyOnceWith({ singleKeyShortcuts: false });
  });
});
