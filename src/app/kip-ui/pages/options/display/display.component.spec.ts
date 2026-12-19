import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EMPTY, of } from 'rxjs';
import { signal } from '@angular/core';
import { BreakpointObserver } from '@angular/cdk/layout';
import { ToastService } from '../../../../core/services/toast.service';
import { AppService } from '../../../../core/services/app-service';
import { SettingsService } from '../../../../core/services/settings.service';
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
    public hasDayNightSource = signal(true);

    public setBrightness(): void { }
}

class ToastServiceMock {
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
}

describe('SettingsNotificationsComponent', () => {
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
                { provide: PluginConfigClientService, useClass: PluginConfigClientServiceMock }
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

    describe('history provider', () => {
        const pluginService = () => TestBed.inject(PluginConfigClientService) as unknown as PluginConfigClientServiceMock;
        const kipPlugin = (historySeriesServiceEnabled: boolean) => ({
            ok: true,
            data: { id: 'kip', state: { enabled: true, configuration: { historySeriesServiceEnabled, nodeSqliteAvailable: true } } }
        });
        const open = async () => {
            fixture = TestBed.createComponent(SettingsDisplayComponent);
            component = fixture.componentInstance;
            fixture.detectChanges();
            await flushPromises();
        };
        const save = async () => {
            component['saveAllSettings']();
            await flushPromises();
            await flushPromises();
        };

        it('saves the page without writing to the plugin when the provider is unchanged', async () => {
            pluginService().getPlugin.mockResolvedValue(kipPlugin(true));
            await open();
            pluginService().savePluginConfig.mockClear();

            await save();

            expect(pluginService().savePluginConfig).not.toHaveBeenCalled();
            expect(toast.show).toHaveBeenCalledWith('Configuration saved', 1000, true, 'message');
        });

        it('never writes to the plugin when its configuration could not be read', async () => {
            pluginService().getPlugin.mockResolvedValue({ ok: false, error: { reason: 'unauthorized', message: 'Unauthorized' } });
            await open();
            pluginService().savePluginConfig.mockClear();

            await save();

            expect(pluginService().savePluginConfig).not.toHaveBeenCalled();
            expect(toast.show).toHaveBeenCalledWith('Configuration saved', 1000, true, 'message');
        });

        it('writes the provider the user changed, and says the rest is saved when the server refuses it', async () => {
            pluginService().getPlugin.mockResolvedValue(kipPlugin(true));
            await open();
            pluginService().savePluginConfig.mockResolvedValue({ ok: false, error: { reason: 'unauthorized', message: 'Unauthorized' } });
            component['providerMode'].set('other');

            await save();

            expect(pluginService().savePluginConfig).toHaveBeenCalledWith('kip', {
                configuration: { historySeriesServiceEnabled: false, registerAsHistoryApiProvider: false }
            });
            expect(toast.show).toHaveBeenCalledWith(
                'Settings saved, but the history provider could not be saved on the server. Sign in with an administrator account to change it.',
                0, false, 'problem');
        });
    });
});
