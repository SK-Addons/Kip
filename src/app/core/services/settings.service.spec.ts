import { TestBed } from '@angular/core/testing';
import { BehaviorSubject, Subject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { signal } from '@angular/core';
import { SettingsService } from './settings.service';
import { StorageService } from './storage.service';
import { ApplicationDataApiClientService } from './application-data-api-client.service';
import { ToastService } from './toast.service';
import { AuthenticationService } from '../session/authentication.service';
import type { TSkUserLevel } from '../interfaces/signalk-auth.interfaces';
import type { IConfig } from '../interfaces/app-settings.interfaces';
import { sessionOf } from '../../../test-helpers/session.test-helper';
import { ConfigWriterService } from '../config/config-writer.service';
import { ConfigService } from '../config/config.service';
import { configAccessFor } from '../config/config-access';

describe('SettingsService', () => {
  const dashboards = [{ id: 'd-0', name: 'Main', configuration: [] }];
  let toastShow: ReturnType<typeof vi.fn>;
  let refreshLoginStatus: ReturnType<typeof vi.fn>;
  let read: ReturnType<typeof vi.fn>;
  let writer: { setActive: ReturnType<typeof vi.fn>; queue: ReturnType<typeof vi.fn>; queueDashboards: ReturnType<typeof vi.fn>; replace: ReturnType<typeof vi.fn> };
  let access: ReturnType<typeof signal<ReturnType<typeof configAccessFor>>>;

  /** Starts SettingsService on a configuration ConfigService loaded, on the server (signed in) or in the browser. */
  const start = (configVersion: number, signedIn: boolean, appExtra: Record<string, unknown> = {}, level: TSkUserLevel = 'readwrite', loaded = true): SettingsService => {
    const app = { configVersion, notificationConfig: {}, unitDefaults: {}, dataSets: [], ...appExtra };
    localStorage.setItem('appConfig', JSON.stringify(app));
    localStorage.setItem('dashboardsConfig', JSON.stringify(dashboards));
    toastShow = vi.fn();
    refreshLoginStatus = vi.fn().mockResolvedValue(undefined);
    read = vi.fn().mockResolvedValue({ ok: false, error: { reason: 'not-found', statusCode: 404, message: '' } });
    const session = signedIn ? sessionOf('user', { name: 'captain', level }) : sessionOf('anonymous');
    access = signal(configAccessFor(session));
    writer = { setActive: vi.fn(), queue: vi.fn(), queueDashboards: vi.fn(), replace: vi.fn().mockResolvedValue({ ok: true, statusCode: 200, data: null }) };
    TestBed.configureTestingModule({
      providers: [
        { provide: StorageService, useValue: { storageServiceReady$: new BehaviorSubject(true) } },
        { provide: ToastService, useValue: { show: toastShow } },
        { provide: ApplicationDataApiClientService, useValue: { read, waitUntilReady: vi.fn().mockResolvedValue(true) } },
        { provide: AuthenticationService, useValue: { isSignedIn: signal(signedIn), session: signal(session), refreshLoginStatus, identity: signal(signedIn ? 'user:captain' : 'none'), identityChanged$: new Subject<void>() } },
        { provide: ConfigWriterService, useValue: { ...writer, access, conflicts: signal(0), pendingWrites: signal(0), lastError: signal(null), discard: vi.fn() } }
      ]
    });
    if (loaded) TestBed.inject(ConfigService).load({ app, dashboards, theme: { themeName: '' } } as unknown as IConfig);
    const service = TestBed.inject(SettingsService);
    vi.spyOn(service, 'reloadApp').mockImplementation(() => undefined);
    return service;
  };

  afterEach(() => localStorage.clear());

  it('C3 refuses to replace a read-only account\'s server configuration', async () => {
    const service = start(13, true, {}, 'readonly');

    await service.loadDemoConfig();
    await service.resetSettings();

    expect(writer.replace).not.toHaveBeenCalled();
    expect(service.reloadApp).not.toHaveBeenCalled();
    expect(toastShow).toHaveBeenCalledTimes(2);
  });

  it('loads the demo configuration, then reloads once it is saved', async () => {
    const service = start(13, true);

    await service.loadDemoConfig();

    expect(writer.replace).toHaveBeenCalledWith(expect.objectContaining({ dashboards: expect.any(Array) }));
    expect(service.reloadApp).toHaveBeenCalledTimes(1);
  });

  it('does not reload, and says so, when the server refuses the new configuration', async () => {
    const service = start(13, true);
    writer.replace.mockResolvedValue({ ok: false, error: { reason: 'network', message: 'down' } });

    await service.loadDemoConfig();

    expect(service.reloadApp).not.toHaveBeenCalled();
    expect(toastShow).toHaveBeenCalledWith('Configuration not saved: down', 0, false, 'issue');
  });

  it.each([
    ['the template when there is one', { app: { configVersion: 13 }, dashboards: [{ id: 'd-1' }], theme: { themeName: '' } }],
    ['the blank configuration otherwise', null]
  ])('D7 starts a server configuration again from %s', async (_case, template) => {
    const service = start(13, true);
    if (template) read.mockResolvedValue({ ok: true, statusCode: 200, data: template });

    await service.resetSettings();

    expect(writer.replace).toHaveBeenCalledWith(template ?? expect.objectContaining({ dashboards: [expect.objectContaining({ name: 'Dashboard 1' })] }));
    expect(service.reloadApp).toHaveBeenCalled();
    // Starting fresh on the server keeps the dashboards this browser has.
    expect(localStorage.getItem('dashboardsConfig')).toBe(JSON.stringify(dashboards));
  });
});
