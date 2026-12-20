import { TestBed } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MatSnackBar } from '@angular/material/snack-bar';
import { SettingsService } from './settings.service';
import { StorageService } from './storage.service';
import { AuthenticationService } from './authentication.service';
import { signal } from '@angular/core';

describe('SettingsService', () => {
  it('should be created', () => {
    TestBed.configureTestingModule({ providers: [SettingsService] });
    const service = TestBed.inject(SettingsService);
    expect(service).toBeTruthy();
  });

  describe('loadDemoConfig (shared/server config)', () => {
    let storageMock: {
      activeConfigFileVersion: number;
      storageServiceReady$: BehaviorSubject<boolean>;
      isRemoteContextBootstrapped: () => boolean;
      initConfig: unknown;
      setConfig: ReturnType<typeof vi.fn>;
    };
    let snackMock: { open: ReturnType<typeof vi.fn> };
    let service: SettingsService;

    beforeEach(() => {
      storageMock = {
        activeConfigFileVersion: 0,
        storageServiceReady$: new BehaviorSubject<boolean>(true),
        isRemoteContextBootstrapped: () => false,
        initConfig: null,
        setConfig: vi.fn().mockResolvedValue(null)
      };
      snackMock = { open: vi.fn() };

      TestBed.configureTestingModule({
        providers: [
          SettingsService,
          { provide: StorageService, useValue: storageMock },
          { provide: MatSnackBar, useValue: snackMock }
        ]
      });

      service = TestBed.inject(SettingsService);
      service.configOnServer = true;
      vi.spyOn(service, 'reloadApp').mockImplementation(() => undefined);
    });

    it('reloads only after the demo config save resolves', async () => {
      let resolveSave!: (value: unknown) => void;
      storageMock.setConfig.mockReturnValueOnce(new Promise((resolve) => { resolveSave = resolve; }));

      service.loadDemoConfig();
      await Promise.resolve();

      expect(storageMock.setConfig).toHaveBeenCalledWith('user', 'default', expect.anything());
      // Reload must wait for the write, not race it.
      expect(service.reloadApp).not.toHaveBeenCalled();

      resolveSave(null);
      await Promise.resolve();
      await Promise.resolve();

      expect(service.reloadApp).toHaveBeenCalledTimes(1);
    });

    it('does not reload and surfaces an error when the demo config save fails', async () => {
      storageMock.setConfig.mockRejectedValueOnce(new Error('network down'));

      service.loadDemoConfig();
      await Promise.resolve();
      await Promise.resolve();

      // The save must actually be attempted (not skipped) before we assert no reload.
      expect(storageMock.setConfig).toHaveBeenCalledWith('user', 'default', expect.anything());
      expect(service.reloadApp).not.toHaveBeenCalled();
      expect(snackMock.open).toHaveBeenCalled();
    });

    it('does nothing when storage is not ready', async () => {
      storageMock.storageServiceReady$.next(false);

      service.loadDemoConfig();
      await Promise.resolve();

      expect(storageMock.setConfig).not.toHaveBeenCalled();
      expect(service.reloadApp).not.toHaveBeenCalled();
    });
  });

  describe('startup with a configuration to upgrade', () => {
    const connection = {
      configVersion: 12, kipUUID: 'kip-1', signalKSubscribeAll: false, useSharedConfig: true, sharedConfigName: 'default'
    };
    const dashboards = [{ id: 'd-0', name: 'Main', configuration: [] }];
    let patchConfig: ReturnType<typeof vi.fn>;

    /** Starts SettingsService with the configuration on the server (signed in) or in the browser. */
    const start = (configVersion: number, signedIn: boolean, appExtra: Record<string, unknown> = {}): SettingsService => {
      const app = { configVersion, notificationConfig: {}, unitDefaults: {}, dataSets: [], ...appExtra };
      localStorage.setItem('connectionConfig', JSON.stringify(connection));
      localStorage.setItem('appConfig', JSON.stringify(app));
      localStorage.setItem('dashboardsConfig', JSON.stringify(dashboards));
      localStorage.setItem('themeConfig', JSON.stringify({ themeName: '' }));
      patchConfig = vi.fn();
      TestBed.configureTestingModule({
        providers: [
          {
            provide: StorageService, useValue: {
              activeConfigFileVersion: 0,
              storageServiceReady$: new BehaviorSubject<boolean>(true),
              isRemoteContextBootstrapped: () => true,
              initConfig: { app, dashboards, theme: { themeName: '' } },
              patchConfig
            }
          },
          { provide: MatSnackBar, useValue: { open: vi.fn() } },
          { provide: AuthenticationService, useValue: { isSignedIn: signal(signedIn) } }
        ]
      });
      return TestBed.inject(SettingsService);
    };

    afterEach(() => localStorage.clear());

    it.each([12, 13])('keeps the connection settings with a version %i configuration', version => {
      const service = start(version, true);

      expect(service.configUpgrade()).toBe(version === 12);
      expect(service.getConnectionConfig()).toMatchObject({ configVersion: 12, kipUUID: 'kip-1', useSharedConfig: true });
    });

    it('does not save the old shared configuration over the upgraded one', () => {
      const service = start(12, true);

      service.saveDashboards([]);
      service.setInstanceName('Helm');

      expect(patchConfig).not.toHaveBeenCalled();
    });

    it('does not save the old local configuration over the upgraded one', () => {
      const service = start(12, false);

      service.saveDashboards([]);

      expect(JSON.parse(localStorage.getItem('dashboardsConfig')!)).toEqual(dashboards);
    });

    it('saves as usual with a current configuration', () => {
      const service = start(13, true);
      patchConfig.mockClear();

      service.saveDashboards([]);

      expect(patchConfig).toHaveBeenCalledWith('Dashboards', []);
    });

    it.each([{}, { widgetTitleSize: 'huge' }])('has no widget title size until the user chooses one: %o', appExtra => {
      expect(start(13, false, appExtra).getWidgetTitleSize()).toBeUndefined();
    });

    it('keeps the widget title size when it saves the settings missing from the configuration', () => {
      const service = start(13, false, { widgetTitleSize: 'large' });

      expect(service.getWidgetTitleSize()).toBe('large');
      expect(JSON.parse(localStorage.getItem('appConfig')!).widgetTitleSize).toBe('large');
    });

    it('saves the widget title size the user chooses', () => {
      const service = start(13, false);

      service.setWidgetTitleSize('proportional');

      expect(JSON.parse(localStorage.getItem('appConfig')!).widgetTitleSize).toBe('proportional');
    });
  });
});
