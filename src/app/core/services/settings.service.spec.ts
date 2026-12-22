import { TestBed } from '@angular/core/testing';
import { BehaviorSubject, Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MatSnackBar } from '@angular/material/snack-bar';
import { SettingsService } from './settings.service';
import { StorageService } from './storage.service';
import { AuthenticationService } from '../session/authentication.service';
import { signal } from '@angular/core';
import type { TSkUserLevel } from '../interfaces/signalk-auth.interfaces';
import { sessionOf } from '../../../test-helpers/session.test-helper';
import { ConfigWriterService } from '../config/config-writer.service';
import { configAccessFor } from '../config/config-access';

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
      writeRefused$: Subject<void>;
    };
    let snackMock: { open: ReturnType<typeof vi.fn> };
    let service: SettingsService;

    beforeEach(() => {
      storageMock = {
        activeConfigFileVersion: 0,
        storageServiceReady$: new BehaviorSubject<boolean>(true),
        isRemoteContextBootstrapped: () => false,
        initConfig: null,
        setConfig: vi.fn().mockResolvedValue(null),
        writeRefused$: new Subject<void>()
      };
      snackMock = { open: vi.fn() };

      TestBed.configureTestingModule({
        providers: [
          SettingsService,
          { provide: StorageService, useValue: storageMock },
          { provide: MatSnackBar, useValue: snackMock },
          {
            provide: ConfigWriterService,
            useValue: {
              access: signal(configAccessFor(sessionOf('user', { name: 'captain', level: 'readwrite' }))),
              pendingWrites: signal(0), lastError: signal(null), setActive: vi.fn(), queue: vi.fn(), discard: vi.fn()
            }
          }
        ]
      });

      service = TestBed.inject(SettingsService);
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
    const dashboards = [{ id: 'd-0', name: 'Main', configuration: [] }];
    let patchConfig: ReturnType<typeof vi.fn>;
    let setConfig: ReturnType<typeof vi.fn>;
    let snackOpen: ReturnType<typeof vi.fn>;
    let refreshLoginStatus: ReturnType<typeof vi.fn>;
    let writeRefused$: Subject<void>;
    let getDefaultConfigTemplate: ReturnType<typeof vi.fn>;
    let writer: { setActive: ReturnType<typeof vi.fn>; queue: ReturnType<typeof vi.fn> };
    let access: ReturnType<typeof signal<ReturnType<typeof configAccessFor>>>;

    /** Starts SettingsService with the configuration on the server (signed in) or in the browser. */
    const start = (configVersion: number, signedIn: boolean, appExtra: Record<string, unknown> = {}, level: TSkUserLevel = 'readwrite'): SettingsService => {
      const app = { configVersion, notificationConfig: {}, unitDefaults: {}, dataSets: [], ...appExtra };
      localStorage.setItem('appConfig', JSON.stringify(app));
      localStorage.setItem('dashboardsConfig', JSON.stringify(dashboards));
      localStorage.setItem('themeConfig', JSON.stringify({ themeName: '' }));
      patchConfig = vi.fn();
      setConfig = vi.fn().mockResolvedValue(null);
      snackOpen = vi.fn();
      refreshLoginStatus = vi.fn().mockResolvedValue(undefined);
      writeRefused$ = new Subject<void>();
      getDefaultConfigTemplate = vi.fn().mockResolvedValue(null);
      const session = signedIn ? sessionOf('user', { name: 'captain', level }) : sessionOf('anonymous');
      writer = { setActive: vi.fn(), queue: vi.fn() };
      access = signal(configAccessFor(session));
      TestBed.configureTestingModule({
        providers: [
          {
            provide: StorageService, useValue: {
              activeConfigFileVersion: 0,
              storageServiceReady$: new BehaviorSubject<boolean>(true),
              isRemoteContextBootstrapped: () => true,
              initConfig: { app, dashboards, theme: { themeName: '' } },
              patchConfig,
              setConfig,
              writeRefused$,
              getDefaultConfigTemplate
            }
          },
          { provide: MatSnackBar, useValue: { open: snackOpen } },
          { provide: AuthenticationService, useValue: { isSignedIn: signal(signedIn), session: signal(session), refreshLoginStatus, identity: signal(signedIn ? 'user:captain' : 'none'), identityChanged$: new Subject<void>() } },
          {
            provide: ConfigWriterService,
            useValue: { ...writer, access, pendingWrites: signal(0), lastError: signal(null), discard: vi.fn() }
          }
        ]
      });
      return TestBed.inject(SettingsService);
    };

    afterEach(() => localStorage.clear());

    it.each([12, 13])('asks for an upgrade of a version 12 configuration only (version %i)', version => {
      const service = start(version, true);

      expect(service.configUpgrade()).toBe(version === 12);
    });

    it('does not save the old shared configuration over the upgraded one', () => {
      const service = start(12, true);

      service.saveDashboards([]);
      service.setInstanceName('Helm');

      expect(patchConfig).not.toHaveBeenCalled();
      expect(writer.setActive).toHaveBeenLastCalledWith(false);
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

    it('C3 keeps a read-only account\'s changes in memory', () => {
      const service = start(13, true, {}, 'readonly');
      patchConfig.mockClear();

      service.saveDashboards([]);
      service.setInstanceName('Helm');

      expect(service.configStorage).toBe('server-read-only');
      expect(patchConfig).not.toHaveBeenCalled();
      expect(localStorage.getItem('dashboardsConfig')).toBe(JSON.stringify(dashboards));
    });

    it('C3 refuses to replace a read-only account\'s server configuration', () => {
      const service = start(13, true, {}, 'readonly');
      vi.spyOn(service, 'reloadApp').mockImplementation(() => undefined);

      service.loadDemoConfig();
      service.resetSettings();

      expect(setConfig).not.toHaveBeenCalled();
      expect(service.reloadApp).not.toHaveBeenCalled();
      expect(snackOpen).toHaveBeenCalledTimes(2);
    });

    it.each([
      ['the template when there is one', { app: { configVersion: 13 }, dashboards: [{ id: 'd-1' }], theme: { themeName: '' } }],
      ['the blank configuration otherwise', null]
    ])('D7 creates a server configuration from %s', async (_case, template) => {
      const service = start(13, true);
      vi.spyOn(service, 'reloadApp').mockImplementation(() => undefined);
      getDefaultConfigTemplate.mockResolvedValueOnce(template);

      service.resetSettings();
      await vi.waitFor(() => expect(service.reloadApp).toHaveBeenCalled());

      expect(setConfig).toHaveBeenCalledWith('user', 'default', template ?? expect.objectContaining({ dashboards: [] }));
      // Starting fresh on the server keeps the dashboards this browser has.
      expect(localStorage.getItem('dashboardsConfig')).toBe(JSON.stringify(dashboards));
    });

    it('E5 D6/D9 keeps changes in memory once the server refuses a save because the rights were lowered', async () => {
      const service = start(13, true);
      refreshLoginStatus.mockResolvedValue(sessionOf('user', { name: 'captain', level: 'readonly' }));
      patchConfig.mockClear();

      refreshLoginStatus.mockImplementation(async () => {
        const readOnly = sessionOf('user', { name: 'captain', level: 'readonly' });
        access.set(configAccessFor(readOnly));
        return readOnly;
      });

      writeRefused$.next();
      await vi.waitFor(() => expect(service.configStorage).toBe('server-read-only'));
      service.saveDashboards([]);

      expect(refreshLoginStatus).toHaveBeenCalledWith({ force: true });
      expect(patchConfig).not.toHaveBeenCalled();
    });

    it('D9 leaves a refused save to the restart when the user is no longer signed in', async () => {
      const service = start(13, true);
      refreshLoginStatus.mockResolvedValue(sessionOf('signed-out'));

      writeRefused$.next();
      await vi.waitFor(() => expect(refreshLoginStatus).toHaveBeenCalled());
      await Promise.resolve();

      expect(service.configStorage).toBe('server');
      expect(snackOpen).not.toHaveBeenCalled();
    });

    it.each([{}, { widgetTitleSize: 'huge' }])('has no widget title size until the user chooses one: %o', appExtra => {
      expect(start(13, false, appExtra).getWidgetTitleSize()).toBeUndefined();
    });

    it('reads the settings without writing the missing ones', () => {
      const service = start(13, false, { widgetTitleSize: 'large' });

      expect(service.getWidgetTitleSize()).toBe('large');
      expect(service.getSplitShellWidth()).toBe(0.5);
      expect(writer.queue).not.toHaveBeenCalled();
      expect(JSON.parse(localStorage.getItem('appConfig')!).splitShellWidth).toBeUndefined();
    });

    it('hands the widget title size the user chooses to the writer', () => {
      const service = start(13, false);

      service.setWidgetTitleSize('proportional');

      expect(writer.queue).toHaveBeenCalledWith([{ key: 'widgetTitleSize', value: 'proportional', identity: 'none' }]);
    });
  });
});
