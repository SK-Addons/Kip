import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EMPTY, of } from 'rxjs';
import { signal } from '@angular/core';
import { ToastService } from '../../../../core/ui/toast.service';
import { ThemeService } from '../../../../core/theme/theme.service';
import { ConfigService } from '../../../../core/config/config.service';
import { fakeConfigService, IFakeConfigService } from '../../../../../test-helpers/config.test-helper';
import { HistoryApiClientService } from '../../../../core/history/history-api-client.service';
import { AuthenticationService } from '../../../../core/session/authentication.service';
import { PluginConfigClientService } from '../../../../core/plugin/plugin-config-client.service';

import { SettingsDisplayComponent } from './display.component';

class ThemeServiceMock {
    public isNightMode = signal(false);
    public hasDayNightSource = signal(false);
    public brightnessPreview = signal<number | null>(null);
}

class ToastServiceMock {
    public acknowledge = vi.fn();
    public show = vi.fn().mockReturnValue({
        onAction: () => EMPTY,
        afterDismissed: () => of({ dismissedByAction: false })
    });
}

class PluginConfigClientServiceMock {
    public getPlugin = vi.fn().mockResolvedValue({
        ok: true,
        data: {
            id: 'derived-data',
            state: {
                enabled: false,
                configuration: { sun: false },
                enableLogging: false,
                enableDebug: false
            }
        }
    });
    public savePluginConfig = vi.fn().mockResolvedValue({ ok: true });
    public getPluginStates = vi.fn().mockResolvedValue(new Map());
}

describe('SettingsDisplayComponent', () => {
    const isAdmin = signal(true);
    const canWrite = signal(true);
    const historyApi = { getProviders: vi.fn().mockResolvedValue(['kip']) };
    let component: SettingsDisplayComponent;
    let fixture: ComponentFixture<SettingsDisplayComponent>;
    let toast: ToastServiceMock;
    let config: IFakeConfigService;
    const toggleNamed = (label: string): HTMLButtonElement => ([...fixture.nativeElement.querySelectorAll('mat-slide-toggle')] as HTMLElement[])
        .find(element => element.textContent?.includes(label))!
        .querySelector('button') as HTMLButtonElement;

    const flushPromises = async (): Promise<void> => {
        await new Promise(resolve => setTimeout(resolve));
    };

    beforeEach(async () => {
        config = fakeConfigService();
        await TestBed.configureTestingModule({
            imports: [SettingsDisplayComponent],
            providers: [
                { provide: ThemeService, useClass: ThemeServiceMock },
                { provide: ToastService, useClass: ToastServiceMock },
                { provide: ConfigService, useValue: config },
                { provide: PluginConfigClientService, useClass: PluginConfigClientServiceMock },
                { provide: AuthenticationService, useValue: { isAdmin, canWrite } },
                { provide: HistoryApiClientService, useValue: historyApi }
            ]
        })
            .compileComponents();
    });

    beforeEach(() => {
        fixture = TestBed.createComponent(SettingsDisplayComponent);
        component = fixture.componentInstance;
        toast = TestBed.inject(ToastService) as unknown as ToastServiceMock;
        fixture.detectChanges();
    });

    it('should create', () => {
        expect(component).toBeTruthy();
    });

    it('shows the widget title sizes, with none selected until the user chooses', () => {
        const buttons = [...fixture.nativeElement.querySelectorAll('.title-size')] as HTMLElement[];

        expect(buttons.map(button => button.textContent?.replace(/Aa/g, '').trim())).toEqual(['Small', 'Medium', 'Large', 'Proportional']);
        expect(fixture.nativeElement.querySelector('.title-sizes input:checked')).toBeNull();
    });

    it('saves the widget title size as soon as the user selects it', () => {
        const large = fixture.nativeElement.querySelectorAll('.title-sizes input')[2] as HTMLInputElement;

        large.click();

        expect(config.setSettings).toHaveBeenCalledWith({ widgetTitleSize: 'large' });
    });

    it('saves the wake lock setting as soon as it is switched', () => {
        toggleNamed('Disable the wake lock').click();

        expect(config.setSettings).toHaveBeenCalledWith({ wakeLockDisabled: true });
    });

    it('saves the night mode brightness once the slider is let go, not while it moves', () => {
        const thumb = fixture.nativeElement.querySelector('input[matSliderThumb]') as HTMLInputElement;
        thumb.value = '0.5';

        thumb.dispatchEvent(new Event('input'));
        expect(config.setSettings).not.toHaveBeenCalled();

        thumb.dispatchEvent(new Event('change'));
        expect(config.setSettings).toHaveBeenCalledWith({ nightModeBrightness: 0.5 });
    });

    it('previews the brightness while the slider moves, until it is let go or the page closes', () => {
        const app = TestBed.inject(ThemeService) as unknown as ThemeServiceMock;
        const thumb = fixture.nativeElement.querySelector('input[matSliderThumb]') as HTMLInputElement;
        thumb.value = '0.3';

        thumb.dispatchEvent(new Event('input'));
        expect(app.brightnessPreview()).toBe(0.3);
        thumb.dispatchEvent(new Event('change'));
        expect(app.brightnessPreview()).toBeNull();

        thumb.dispatchEvent(new Event('input'));
        fixture.destroy();
        expect(app.brightnessPreview()).toBeNull();
    });

    describe('remote control', () => {
        const nameField = () => fixture.nativeElement.querySelector('input[placeholder="Ex. Mast"]') as HTMLInputElement;
        const type = (name: string) => {
            nameField().value = name;
            nameField().dispatchEvent(new Event('input'));
        };

        it('waits for the name of this display before saving it, then saves both when the field is left', async () => {
            toggleNamed('Allow remote KIP instances').click();
            await fixture.whenStable(); // ngModel enables the field asynchronously
            expect(config.setSettings).not.toHaveBeenCalled();

            type('Mast');
            expect(config.setSettings).not.toHaveBeenCalled();
            nameField().dispatchEvent(new Event('blur'));

            expect(config.setSettings).toHaveBeenCalledWith({ isRemoteControl: true, instanceName: 'Mast' });
        });

        it('says at once that it needs a name when it is turned on, before the field is touched', async () => {
            const error = () => fixture.nativeElement.querySelector('mat-error') as HTMLElement | null;
            expect(error()).toBeNull();

            toggleNamed('Allow remote KIP instances').click();
            await fixture.whenStable();
            fixture.detectChanges();

            expect(error()?.textContent).toContain('This field is required.');
            type('Mast');
            fixture.detectChanges();
            expect(error()).toBeNull();
        });

        it('keeps the name typed when the page closes before the field is left', async () => {
            toggleNamed('Allow remote KIP instances').click();
            await fixture.whenStable();
            type('Mast');

            fixture.destroy();

            expect(config.setSettings).toHaveBeenCalledWith({ isRemoteControl: true, instanceName: 'Mast' });
        });

        it('forgets the name when it is turned off', async () => {
            config.setSettings({ isRemoteControl: true, instanceName: 'Mast' });
            fixture.detectChanges();
            await fixture.whenStable();
            config.setSettings.mockClear();

            toggleNamed('Allow remote KIP instances').click();

            expect(config.setSettings).toHaveBeenCalledWith({ isRemoteControl: false, instanceName: '' });
        });
    });

    it('shows single warning prompt with Ok action when plugin is installed but not enabled/configured', async () => {
        // Turning auto night mode on checks its plugin first
        component['setAutoNightMode'](true);
        expect(component['autoNightMode']()).toBe(true);
        await flushPromises();

        expect(toast.show).toHaveBeenCalledWith("To enable Automatic Night Mode, the Derived Data plugin must be enabled and the environment.sun path must be set to true. Do you wish to enable the plugin and activate the path?", 0, false, 'issue', 'Ok');
    });

    it('shows prompt for enabling plugin only when plugin is disabled but sun flag is true', async () => {
        const pluginService = TestBed.inject(PluginConfigClientService) as unknown as PluginConfigClientServiceMock;
        pluginService.getPlugin.mockResolvedValue({
            ok: true,
            data: {
                id: 'derived-data',
                state: {
                    enabled: false,
                    configuration: { sun: true },
                    enableLogging: false,
                    enableDebug: false
                }
            }
        });

        // Turning auto night mode on checks its plugin first
        component['setAutoNightMode'](true);
        expect(component['autoNightMode']()).toBe(true);
        await flushPromises();

        expect(toast.show).toHaveBeenCalledWith("To enable Automatic Night Mode, the Derived Data plugin must be enabled. Do you wish to enable the plugin?", 0, false, 'issue', 'Ok');
    });

    it('shows prompt for configuring sun flag only when plugin is enabled but sun flag is false', async () => {
        const pluginService = TestBed.inject(PluginConfigClientService) as unknown as PluginConfigClientServiceMock;
        pluginService.getPlugin.mockResolvedValue({
            ok: true,
            data: {
                id: 'derived-data',
                state: {
                    enabled: true,
                    configuration: { sun: false },
                    enableLogging: false,
                    enableDebug: false
                }
            }
        });

        // Turning auto night mode on checks its plugin first
        component['setAutoNightMode'](true);
        expect(component['autoNightMode']()).toBe(true);
        await flushPromises();

        expect(toast.show).toHaveBeenCalledWith("To enable Automatic Night Mode, the environment.sun path in the Derived Data plugin must be activated. Do you wish to activate the path?", 0, false, 'issue', 'Ok');
    });

    describe('once the user accepts to turn the plugin on', () => {
        beforeEach(() => toast.show.mockReturnValueOnce({ onAction: () => of(undefined), afterDismissed: () => of({ dismissedByAction: true }) }));

        it('turns it on, then saves Automatic Night Mode', async () => {
            const plugins = TestBed.inject(PluginConfigClientService) as unknown as PluginConfigClientServiceMock;
            component['setAutoNightMode'](true);
            await flushPromises();

            expect(plugins.savePluginConfig).toHaveBeenCalledWith('derived-data', { configuration: { sun: true }, enabled: true });
            expect(config.setSettings).toHaveBeenCalledWith({ autoNightMode: true });
        });

        it('says why when it fails, and leaves Automatic Night Mode off', async () => {
            const plugins = TestBed.inject(PluginConfigClientService) as unknown as PluginConfigClientServiceMock;
            plugins.savePluginConfig.mockResolvedValue({ ok: false, error: { message: 'Access forbidden' } });
            component['setAutoNightMode'](true);
            await flushPromises();

            expect(toast.show).toHaveBeenLastCalledWith(expect.stringContaining('Access forbidden'), 0, false, 'problem');
            expect(component['autoNightMode']()).toBe(false);
            expect(config.setSettings).not.toHaveBeenCalled();
        });
    });

    it('D16 greys remote control for a session that may not change data, and says why', async () => {
        canWrite.set(false);
        fixture = TestBed.createComponent(SettingsDisplayComponent);
        fixture.detectChanges();
        await fixture.whenStable(); // ngModel applies the disabled state asynchronously
        fixture.detectChanges();
        canWrite.set(true);
        const element = fixture.nativeElement as HTMLElement;
        const toggle = [...element.querySelectorAll('mat-slide-toggle')].find(t => t.textContent?.includes('Allow remote KIP instances'));

        expect(toggle?.querySelector('button[role="switch"]')?.hasAttribute('disabled')).toBe(true);
        expect(element.querySelector('.settings-warning')?.textContent).toContain('Read/Write');
    });

    it('D16 saves Automatic Night Mode without checking plugins when sun data already arrives', async () => {
        const app = TestBed.inject(ThemeService) as unknown as ThemeServiceMock;
        app.hasDayNightSource.set(true);
        const pluginService = TestBed.inject(PluginConfigClientService) as unknown as PluginConfigClientServiceMock;
        pluginService.getPlugin.mockClear();
        component['setAutoNightMode'](true);
        await flushPromises();
        app.hasDayNightSource.set(false);

        expect(pluginService.getPlugin).not.toHaveBeenCalled();
        expect(config.setSettings).toHaveBeenCalledWith({ autoNightMode: true });
    });

    it.each([
        ['disabled', new Map([['derived-data', false]]), 'not enabled'],
        ['not installed', new Map<string, boolean>(), 'not installed']
    ])('D16 for a non-administrator, says the Derived Data plugin is %s, with OK only', async (_state, states, text) => {
        isAdmin.set(false);
        const pluginService = TestBed.inject(PluginConfigClientService) as unknown as PluginConfigClientServiceMock;
        pluginService.getPluginStates.mockResolvedValue(states);
        component['setAutoNightMode'](true);
        await flushPromises();
        isAdmin.set(true);

        expect(toast.acknowledge).toHaveBeenCalledWith(expect.stringContaining(text));
        expect(pluginService.savePluginConfig).not.toHaveBeenCalled();
        expect(component['autoNightMode']()).toBe(false);
        expect(config.setSettings).not.toHaveBeenCalled();
    });

    describe('history provider', () => {
        const pluginService = () => TestBed.inject(PluginConfigClientService) as unknown as PluginConfigClientServiceMock;
        const open = async (providers: string[]) => {
            historyApi.getProviders.mockResolvedValue(providers);
            fixture = TestBed.createComponent(SettingsDisplayComponent);
            component = fixture.componentInstance;
            fixture.detectChanges();
            await flushPromises();
            fixture.detectChanges();
        };

        it('saves where this display reads history, without writing to the KIP plugin', async () => {
            await open(['kip']);
            pluginService().savePluginConfig.mockClear();
            const serverDefault = (fixture.nativeElement as HTMLElement).querySelector('mat-radio-button[value="default"] input') as HTMLInputElement;

            serverDefault.click();

            expect(config.setSettings).toHaveBeenCalledWith({ historyProvider: 'default' });
            expect(pluginService().savePluginConfig).not.toHaveBeenCalled();
        });

        it('greys KIP and says why when the KIP provider is not on the server', async () => {
            await open(['signalk-to-influxdb2']);
            const element = fixture.nativeElement as HTMLElement;
            const kip = element.querySelector('mat-radio-button[value="kip"] input');

            expect(kip?.hasAttribute('disabled')).toBe(true);
            expect(element.querySelector('.settings-warning')?.textContent).toContain('KIP history is not available');
        });
    });
});
