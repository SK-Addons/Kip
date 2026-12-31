import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatSliderThumb, type MatSliderDragEvent } from '@angular/material/slider';
import { By } from '@angular/platform-browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastService } from '../../../../../core/ui/toast.service';
import { ThemeService } from '../../../../../core/theme/theme.service';
import { ConfigService } from '../../../../../core/config/config.service';
import { AuthenticationService } from '../../../../../core/session/authentication.service';
import { PluginConfigClientService } from '../../../../../core/plugin/plugin-config-client.service';
import { fakeConfigService, type IFakeConfigService } from '../../../../../../test-helpers/config.test-helper';
import { NightModeSettingsComponent } from './night-mode-settings.component';

class ThemeServiceMock {
  public hasDayNightSource = signal(false);
  public brightnessPreview = signal<number | null>(null);
}

class ToastServiceMock {
  public error = vi.fn();
  public completed = vi.fn();
  public ask = vi.fn().mockResolvedValue(false);
}

/** The Derived Data plugin, installed: on or off, with its sun option on or off. */
class PluginConfigClientServiceMock {
  public getPlugin = vi.fn().mockResolvedValue(derivedData(false, false));
  public savePluginConfig = vi.fn().mockResolvedValue({ ok: true });
  public getPluginStates = vi.fn().mockResolvedValue(new Map());
}

function derivedData(enabled: boolean, sun: boolean) {
  return { ok: true, data: { id: 'derived-data', state: { enabled, configuration: { sun }, enableLogging: false, enableDebug: false } } };
}

const flushPromises = () => new Promise(resolve => setTimeout(resolve));

describe('NightModeSettingsComponent', () => {
  const isAdmin = signal(true);
  let fixture: ComponentFixture<NightModeSettingsComponent>;
  let config: IFakeConfigService;
  let toast: ToastServiceMock;
  let theme: ThemeServiceMock;
  let plugins: PluginConfigClientServiceMock;
  const element = () => fixture.nativeElement as HTMLElement;
  const followSun = () => element().querySelector('mat-slide-toggle button[role="switch"]') as HTMLButtonElement;
  const thumb = () => element().querySelector('input[matSliderThumb]') as HTMLInputElement;
  const turnOnFollowSun = async () => {
    followSun().click();
    await fixture.whenStable();
    await flushPromises();
    fixture.detectChanges();
  };

  beforeEach(async () => {
    isAdmin.set(true);
    config = fakeConfigService({ redNightMode: true, autoNightMode: false });
    TestBed.configureTestingModule({
      providers: [
        { provide: ThemeService, useClass: ThemeServiceMock },
        { provide: ToastService, useClass: ToastServiceMock },
        { provide: ConfigService, useValue: config },
        { provide: PluginConfigClientService, useClass: PluginConfigClientServiceMock },
        { provide: AuthenticationService, useValue: { isAdmin, canWrite: signal(true) } }
      ]
    });
    toast = TestBed.inject(ToastService) as unknown as ToastServiceMock;
    theme = TestBed.inject(ThemeService) as unknown as ThemeServiceMock;
    plugins = TestBed.inject(PluginConfigClientService) as unknown as PluginConfigClientServiceMock;
    fixture = TestBed.createComponent(NightModeSettingsComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('greys the brightness while Red only is chosen, and saves Dimmed', async () => {
    expect(thumb().disabled).toBe(true);

    (element().querySelector('mat-button-toggle[value="dimmed"] button') as HTMLButtonElement).click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(config.setSettings).toHaveBeenCalledExactlyOnceWith({ redNightMode: false });
    expect(thumb().disabled).toBe(false);
  });

  it('saves the night mode brightness once the slider is let go, not while it moves', () => {
    thumb().value = '0.5';

    thumb().dispatchEvent(new Event('input'));
    expect(config.setSettings).not.toHaveBeenCalled();

    thumb().dispatchEvent(new Event('change'));
    expect(config.setSettings).toHaveBeenCalledWith({ nightModeBrightness: 0.5 });
  });

  it('previews the brightness while the slider moves, until it is let go or the page closes', () => {
    thumb().value = '0.3';

    thumb().dispatchEvent(new Event('input'));
    expect(theme.brightnessPreview()).toBe(0.3);
    thumb().dispatchEvent(new Event('change'));
    expect(theme.brightnessPreview()).toBeNull();

    // A drag that ends where it began: no change.
    thumb().dispatchEvent(new Event('input'));
    fixture.debugElement.query(By.directive(MatSliderThumb)).injector.get(MatSliderThumb).dragEnd.emit({} as MatSliderDragEvent);
    expect(theme.brightnessPreview()).toBeNull();

    thumb().dispatchEvent(new Event('input'));
    fixture.destroy();
    expect(theme.brightnessPreview()).toBeNull();
  });

  it('D16 saves Follow the sun without checking plugins when sun data already arrives', async () => {
    theme.hasDayNightSource.set(true);

    await turnOnFollowSun();

    expect(plugins.getPlugin).not.toHaveBeenCalled();
    expect(config.setSettings).toHaveBeenCalledExactlyOnceWith({ autoNightMode: true });
  });

  it('stays on while it checks the plugin, and says sun data does not arrive yet', async () => {
    plugins.getPlugin.mockReturnValue(new Promise(() => undefined));
    plugins.getPluginStates.mockReturnValue(new Promise(() => undefined));

    await turnOnFollowSun();

    expect(followSun().getAttribute('aria-checked')).toBe('true');
    expect(element().querySelector('settings-warning')?.textContent).toContain("isn't receiving sun data");
  });

  it('stops checking when Follow the sun is turned off meanwhile, and saves it off', async () => {
    let answer: (value: unknown) => void = () => undefined;
    plugins.getPlugin.mockReturnValue(new Promise(resolve => answer = resolve));
    await turnOnFollowSun();

    followSun().click();
    await fixture.whenStable();
    answer(derivedData(true, true));
    await flushPromises();
    fixture.detectChanges();

    expect(config.setSettings).toHaveBeenCalledExactlyOnceWith({ autoNightMode: false });
    expect(toast.ask).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
    expect(followSun().getAttribute('aria-checked')).toBe('false');
  });

  it.each([
    [false, false, 'the Derived Data plugin and its sun data. Turn them on?'],
    [false, true, 'the Derived Data plugin. Turn it on?'],
    [true, false, 'the sun data of the Derived Data plugin. Turn it on?']
  ])('asks an administrator to turn on what the plugin lacks (plugin on: %s, sun: %s)', async (enabled, sun, question) => {
    plugins.getPlugin.mockResolvedValue(derivedData(enabled, sun));

    await turnOnFollowSun();

    expect(toast.ask).toHaveBeenCalledWith(`Automatic Night Mode needs ${question}`, 'OK');
  });

  describe('once the user accepts to turn the plugin on', () => {
    beforeEach(() => toast.ask.mockResolvedValueOnce(true));

    it('turns it on, then saves Follow the sun', async () => {
      await turnOnFollowSun();

      expect(plugins.savePluginConfig).toHaveBeenCalledWith('derived-data', { configuration: { sun: true }, enabled: true });
      expect(config.setSettings).toHaveBeenCalledExactlyOnceWith({ autoNightMode: true });
    });

    it('says why when it fails, and turns Follow the sun back off', async () => {
      plugins.savePluginConfig.mockResolvedValue({ ok: false, error: { message: 'Access forbidden' } });

      await turnOnFollowSun();
      await fixture.whenStable();

      expect(toast.error).toHaveBeenLastCalledWith(expect.stringContaining('could not be turned on'));
      expect(config.setSettings).not.toHaveBeenCalled();
      expect(followSun().getAttribute('aria-checked')).toBe('false');
    });
  });

  it.each([
    ['disabled', new Map([['derived-data', false]]), 'turn it on'],
    ['not installed', new Map<string, boolean>(), 'install it']
  ])('D16 for a non-administrator, says the Derived Data plugin is %s', async (_state, states, text) => {
    isAdmin.set(false);
    plugins.getPluginStates.mockResolvedValue(states);

    await turnOnFollowSun();
    await fixture.whenStable();

    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining(text));
    expect(plugins.savePluginConfig).not.toHaveBeenCalled();
    expect(config.setSettings).not.toHaveBeenCalled();
    expect(followSun().getAttribute('aria-checked')).toBe('false');
  });
});
