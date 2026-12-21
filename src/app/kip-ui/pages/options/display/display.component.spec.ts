import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EMPTY, of } from 'rxjs';
import { signal } from '@angular/core';
import { BreakpointObserver } from '@angular/cdk/layout';
import { ToastService } from '../../../../core/services/toast.service';
import { AppService } from '../../../../core/services/app-service';
import { SettingsService } from '../../../../core/services/settings.service';
import { SignalKConnectionService } from '../../../../core/services/signalk-connection.service';
import { HistoryApiClientService } from '../../../../core/services/history-api-client.service';
import { AuthenticationService } from '../../../../core/session/authentication.service';
import { PluginConfigClientService } from '../../../../core/services/plugin-config-client.service';

import { SettingsDisplayComponent } from './display.component';
import { MatSlideToggle } from '@angular/material/slide-toggle';

class BreakpointObserverMock {
    public observe() {
        return of({ matches: false, breakpoints: {} });
    }
}

class AppServiceMock {
    public isNightMode = signal(false);
    public hasDayNightSource = signal(false);

    public setBrightness(): void { }
}

class ToastServiceMock {
    public acknowledge = vi.fn();
    public show = vi.fn().mockReturnValue({
        onAction: () => EMPTY,
        afterDismissed: () => of({ dismissedByAction: false })
    });
}

class SettingsServiceMock {
    public getDisablePathValidation() { return false; }
    public getNightModeBrightness() { return 0.27; }
    public getAutoNightMode() { return false; }
    public getThemeName() { return ''; }
    public getRedNightMode() { return false; }
    public getWidgetTitleSize(): string | undefined { return undefined; }
    public getIsRemoteControl() { return false; }
    public getInstanceName() { return ''; }
    public getSplitShellEnabled() { return false; }
    public getSplitShellSide() { return 'left' as const; }
    public getSplitShellSwipeDisabled() { return false; }
    public getWidgetHistoryDisabled() { return false; }
    public getWakeLockDisabled() { return false; }
    public setAutoNightMode(): void { }
    public setRedNightMode(): void { }
    public setWidgetTitleSize = vi.fn();
    public setNightModeBrightness(): void { }
    public setIsRemoteControl(): void { }
    public setInstanceName(): void { }
    public setThemeName(): void { }
    public setSplitShellEnabled(): void { }
    public setSplitShellSide(): void { }
    public setSplitShellSwipeDisabled(): void { }
    public setWidgetHistoryDisabled(): void { }
    public setWakeLockDisabled = vi.fn();
    public setDisablePathValidation(): void { }
    public historyProvider = signal<'kip' | 'default'>('kip');
    public setHistoryProvider = vi.fn();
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

describe('SettingsNotificationsComponent', () => {
    const isAdmin = signal(true);
    const canWrite = signal(true);
    const historyApi = { getProviders: vi.fn().mockResolvedValue(['kip']) };
    let component: SettingsDisplayComponent;
    let fixture: ComponentFixture<SettingsDisplayComponent>;
    let toast: ToastServiceMock;

    const flushPromises = async (): Promise<void> => {
        await Promise.resolve();
        await Promise.resolve();
    };

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [SettingsDisplayComponent],
            providers: [
                { provide: BreakpointObserver, useClass: BreakpointObserverMock },
                { provide: AppService, useClass: AppServiceMock },
                { provide: ToastService, useClass: ToastServiceMock },
                { provide: SettingsService, useClass: SettingsServiceMock },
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

    it('saves the widget title size the user selects', async () => {
        const settings = TestBed.inject(SettingsService) as unknown as SettingsServiceMock;
        const large = fixture.nativeElement.querySelectorAll('.title-sizes input')[2] as HTMLInputElement;

        large.click();
        fixture.detectChanges();
        (component as unknown as { saveAllSettings: () => void }).saveAllSettings();
        await flushPromises();

        expect(settings.setWidgetTitleSize).toHaveBeenCalledWith('large');
    });

    it('saves the wake lock setting', async () => {
        const settings = TestBed.inject(SettingsService) as unknown as SettingsServiceMock;
        const toggle = ([...fixture.nativeElement.querySelectorAll('mat-slide-toggle')] as HTMLElement[])
            .find(element => element.textContent?.includes('Disable the wake lock'))!
            .querySelector('button') as HTMLButtonElement;

        toggle.click();
        fixture.detectChanges();
        (component as unknown as { saveAllSettings: () => void }).saveAllSettings();
        await flushPromises();

        expect(settings.setWakeLockDisabled).toHaveBeenCalledWith(true);
    });

    it('shows single warning prompt with Ok action when plugin is installed but not enabled/configured', async () => {
        // Toggle auto night mode on
        component['isAutoNightModeSupported']({ checked: true, source: {} as MatSlideToggle });
        expect(component['autoNightMode']()).toBe(true);

        // Trigger save which validates
        component['saveAllSettings']();
        await flushPromises();

        expect(toast.show).toHaveBeenCalledWith("To enable Automatic Night Mode, the Derived Data plugin must be enabled and the environment.sun path must be set to true. Do you wish to enable & and activate the path?", 0, false, 'issue', 'Ok');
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

        // Toggle auto night mode on
        component['isAutoNightModeSupported']({ checked: true, source: {} as MatSlideToggle });
        expect(component['autoNightMode']()).toBe(true);

        // Trigger save which validates
        component['saveAllSettings']();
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

        // Toggle auto night mode on
        component['isAutoNightModeSupported']({ checked: true, source: {} as MatSlideToggle });
        expect(component['autoNightMode']()).toBe(true);

        // Trigger save which validates
        component['saveAllSettings']();
        await flushPromises();

        expect(toast.show).toHaveBeenCalledWith("To enable Automatic Night Mode, the environment.sun path in the Derived Data plugin must be activated. Do you wish to activate the path?", 0, false, 'issue', 'Ok');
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
        expect(element.querySelector('.warning-note')?.textContent).toContain('Read/Write');
    });

    it('D16 saves Automatic Night Mode without checking plugins when sun data already arrives', async () => {
        const app = TestBed.inject(AppService) as unknown as AppServiceMock;
        app.hasDayNightSource.set(true);
        const pluginService = TestBed.inject(PluginConfigClientService) as unknown as PluginConfigClientServiceMock;
        pluginService.getPlugin.mockClear();
        component['autoNightMode'].set(true);
        component['saveAllSettings']();
        await flushPromises();
        app.hasDayNightSource.set(false);

        expect(pluginService.getPlugin).not.toHaveBeenCalled();
        expect(toast.show).toHaveBeenCalledWith('Configuration saved', 1000, true, 'message');
    });

    it.each([
        ['disabled', new Map([['derived-data', false]]), 'not enabled'],
        ['not installed', new Map<string, boolean>(), 'not installed']
    ])('D16 for a non-administrator, says the Derived Data plugin is %s, with OK only', async (_state, states, text) => {
        isAdmin.set(false);
        const pluginService = TestBed.inject(PluginConfigClientService) as unknown as PluginConfigClientServiceMock;
        pluginService.getPluginStates.mockResolvedValue(states);
        component['autoNightMode'].set(true);
        component['saveAllSettings']();
        await flushPromises();
        isAdmin.set(true);

        expect(toast.acknowledge).toHaveBeenCalledWith(expect.stringContaining(text));
        expect(pluginService.savePluginConfig).not.toHaveBeenCalled();
    });

    describe('history provider', () => {
        const pluginService = () => TestBed.inject(PluginConfigClientService) as unknown as PluginConfigClientServiceMock;
        const settings = () => TestBed.inject(SettingsService) as unknown as SettingsServiceMock;
        const open = async (providers: string[]) => {
            TestBed.inject(SignalKConnectionService).serverVersion$.next('2.38.0');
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
            component['providerMode'].set('default');

            component['saveAllSettings']();
            await flushPromises();

            expect(settings().setHistoryProvider).toHaveBeenCalledWith('default');
            expect(pluginService().savePluginConfig).not.toHaveBeenCalled();
            expect(toast.show).toHaveBeenCalledWith('Configuration saved', 1000, true, 'message');
        });

        it('greys KIP and says why when the KIP provider is not on the server', async () => {
            await open(['signalk-to-influxdb2']);
            const element = fixture.nativeElement as HTMLElement;
            const kip = element.querySelector('mat-radio-button[value="kip"] input');

            expect(kip?.hasAttribute('disabled')).toBe(true);
            expect(element.querySelector('.warning-note')?.textContent).toContain('KIP history is not available');
        });
    });
});
