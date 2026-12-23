import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IConfigAccess } from '../config/config-access';
import { ConfigService } from '../config/config.service';
import type { IConfig } from '../interfaces/app-settings.interfaces';
import type { ISession } from '../interfaces/signalk-auth.interfaces';
import { SettingsSyncService } from '../config/settings-sync.service';
import { AppNetworkInitService, ISessionStartParts, TSessionStartOutcome } from './app-network-init.service';
import { DataService } from '../data/data.service';
import { DatasetStreamService } from '../history/dataset-stream.service';
import { DialogService } from '../ui/dialog.service';
import { SignalKDeltaService } from '../signalk/signalk-delta.service';
import { AuthenticationService } from './authentication.service';
import { SignInCheckService } from './sign-in-check.service';
import { StartupRetryService } from './startup-retry.service';
import { SessionStartService } from './session-start.service';

describe('SessionStartService', () => {
  let startSession: ReturnType<typeof vi.fn<(parts: ISessionStartParts) => Promise<TSessionStartOutcome>>>;
  let settingsSynced: ReturnType<typeof vi.fn<() => void>>;
  let openFirstStartDialog: ReturnType<typeof vi.fn>;
  const endSession = vi.fn();
  const isDeviceSession = signal(false);
  const identity = signal('user:skipper');
  const kind = signal<ISession['kind']>('user');
  const session = () => ({ kind: kind() });
  const access = signal<Pick<IConfigAccess, 'storage' | 'canReplace'>>({ storage: 'server', canReplace: true });
  const config = { loadForSession: vi.fn(), resetConfiguration: vi.fn(), replaceDocument: vi.fn(), visitFresh: vi.fn(), load: vi.fn(), access };
  const signInCheck = { takeAgreement: vi.fn<(identity: string) => boolean>() };
  const openStartFreshDialog = vi.fn();
  const openUnsupportedConfigurationDialog = vi.fn();
  const openUpgradeDialog = vi.fn();
  const openReadOnlyUpgradeDialog = vi.fn();
  /** The dialogs are only passed on: the answers are given here. */
  const answer = vi.fn<() => Promise<boolean>>();
  const datasets = { waitUntilReady: vi.fn() };

  const startWith = (outcome: TSessionStartOutcome): SessionStartService => {
    startSession.mockResolvedValue(outcome);
    return TestBed.inject(SessionStartService);
  };

  beforeEach(() => {
    startSession = vi.fn<(parts: ISessionStartParts) => Promise<TSessionStartOutcome>>();
    settingsSynced = vi.fn<() => void>();
    openFirstStartDialog = vi.fn();
    config.resetConfiguration.mockReset().mockResolvedValue(true);
    config.replaceDocument.mockReset().mockResolvedValue(true);
    isDeviceSession.set(false);
    TestBed.configureTestingModule({
      providers: [
        { provide: AppNetworkInitService, useValue: { startSession, endSession } },
        { provide: ConfigService, useValue: config },
        { provide: DatasetStreamService, useValue: datasets },
        { provide: SignalKDeltaService, useValue: {} },
        { provide: DataService, useValue: {} },
        { provide: AuthenticationService, useValue: { isDeviceSession, identity, session } },
        { provide: DialogService, useValue: { openFirstStartDialog, openStartFreshDialog, openUnsupportedConfigurationDialog, openUpgradeDialog, openReadOnlyUpgradeDialog } },
        { provide: StartupRetryService, useValue: { answer } },
        { provide: SignInCheckService, useValue: signInCheck },
        { provide: SettingsSyncService, useFactory: () => { settingsSynced(); return {}; } }
      ]
    });
  });

  afterEach(() => localStorage.clear());

  it('starts the session with its configuration and datasets', async () => {
    expect(await startWith('start').start()).toBe('start');

    expect(startSession).toHaveBeenCalledOnce();
    expect(startSession.mock.calls[0][0]).toMatchObject({ config, datasets });
  });

  it('hands the user\'s settings to the sounds and the screen once the configuration is read', async () => {
    const sessionStart = startWith('start');
    expect(settingsSynced).not.toHaveBeenCalled();

    await sessionStart.start();

    expect(settingsSynced).toHaveBeenCalledOnce();
  });

  it('hands nothing when the server refused the configuration', async () => {
    await startWith('refused').start();

    expect(settingsSynced).not.toHaveBeenCalled();
  });

  it('ends what it opened when the session ends', () => {
    startWith('start');
    expect(endSession).not.toHaveBeenCalled();

    TestBed.resetTestingModule();

    expect(endSession).toHaveBeenCalledOnce();
  });

  describe('first start on the server (C2, C6), during the startup', () => {
    /** What the first start told the startup: its configuration was saved. */
    let saved: boolean | undefined;

    /** The startup found no configuration on the server: it runs the first start the service gives it. */
    const firstStart = async (answer: boolean, browserDashboards = false): Promise<void> => {
      // A browser used without an account keeps its dashboards.
      if (browserDashboards) {
        localStorage.setItem('appConfig', JSON.stringify({ configVersion: 13 }));
        localStorage.setItem('dashboardsConfig', JSON.stringify([{ id: 'kept', configuration: [] }]));
      }
      openFirstStartDialog.mockReturnValue(of(answer));
      startSession.mockImplementation(async parts => {
        saved = await (await parts.firstStart())();
        return 'start';
      });
      await TestBed.inject(SessionStartService).start();
    };

    it('asks with what KIP found: this browser\'s dashboards, a device', async () => {
      isDeviceSession.set(true);

      await firstStart(false, true);

      expect(openFirstStartDialog).toHaveBeenCalledWith({ browserConfig: true, device: true });
    });

    it('C2/C6 keeps the dashboards of this browser when asked', async () => {
      await firstStart(true, true);

      expect(config.replaceDocument).toHaveBeenCalledWith(expect.objectContaining({ dashboards: [{ id: 'kept', configuration: [] }] }), true);
      expect(config.resetConfiguration).not.toHaveBeenCalled();
    });

    it('D7 starts fresh, from the template else blank, when the user does not keep them, or nothing was asked', async () => {
      await firstStart(false, true);

      expect(config.replaceDocument).not.toHaveBeenCalled();
      expect(config.resetConfiguration).toHaveBeenCalled();
      expect(saved).toBe(true);
    });

    it('saves nothing when someone else signed in while the question waited', async () => {
      const answer = new Subject<boolean>();
      openFirstStartDialog.mockReturnValue(answer);
      startSession.mockImplementation(async parts => {
        saved = await (await parts.firstStart())();
        return 'start';
      });
      const started = TestBed.inject(SessionStartService).start();

      identity.set('user:crew');
      answer.next(false);
      await started;
      identity.set('user:skipper');

      expect(config.resetConfiguration).not.toHaveBeenCalled();
      expect(saved).toBe(true);
    });

    it('tells the startup when the configuration it gives could not be saved', async () => {
      config.resetConfiguration.mockResolvedValue(false);

      await firstStart(false);

      expect(saved).toBe(false);
    });
  });

  describe('E9 the configuration of an older KIP', () => {
    const document = { app: { configVersion: 12 }, theme: null, dashboards: [] } as unknown as IConfig;
    let next: Awaited<ReturnType<ISessionStartParts['olderFound']>>;

    const olderFound = async (upgrade: boolean, previousFile?: true, canReplace = true): Promise<void> => {
      access.set({ storage: canReplace ? 'server' : 'server-read-only', canReplace });
      answer.mockReset().mockResolvedValue(upgrade);
      startSession.mockImplementation(async parts => {
        next = await parts.olderFound({ kind: 'older', document, previousFile });
        return 'start';
      });
      await TestBed.inject(SessionStartService).start();
    };

    it.each([true, false])('shows a read-only user a converted copy or a fresh configuration, and saves nothing (convert: %s)', async convert => {
      config.load.mockReset();
      config.visitFresh.mockReset();
      openUpgradeDialog.mockClear();
      await olderFound(convert, true, false);
      expect(typeof next === 'function' && await next()).toBe(true);

      expect(openReadOnlyUpgradeDialog).toHaveBeenCalled();
      expect(openUpgradeDialog).not.toHaveBeenCalled();
      expect(config.load.mock.calls).toEqual(convert ? [[{ ...document, app: { configVersion: 13 } }]] : []);
      expect(config.visitFresh).toHaveBeenCalledTimes(convert ? 0 : 1);
      expect(config.resetConfiguration).not.toHaveBeenCalled();
      expect(config.replaceDocument).not.toHaveBeenCalled();
    });

    it('asks, and goes on with the upgrade', async () => {
      await olderFound(true, true);

      expect(openUpgradeDialog).toHaveBeenCalledWith('server', true);
      expect(next).toBe('upgrade');
    });

    it.each([
      ['keeps a copy of it', undefined, document],
      ['makes no copy of one that stays in the older KIP\'s file', true, undefined]
    ] as const)('starts fresh when asked to, and %s', async (_, previousFile, copied) => {
      await olderFound(false, previousFile);
      if (typeof next === 'function') await next();

      expect(config.resetConfiguration).toHaveBeenCalledExactlyOnceWith(true, copied);
    });
  });

  describe('R4 a configuration KIP cannot use', () => {
    const document = { app: { configVersion: 99 } };
    const why = 'Your configuration comes from a newer, unsupported version of KIP.';
    /** What the service chose. */
    let next: Awaited<ReturnType<ISessionStartParts['startFresh']>>;

    const startFresh = async (): Promise<void> => {
      startSession.mockImplementation(async parts => {
        next = await parts.startFresh({ kind: 'unusable', why, document });
        return 'start';
      });
      await TestBed.inject(SessionStartService).start();
    };
    const save = () => typeof next === 'function' ? next() : Promise.reject(new Error(`nothing to save: ${next}`));

    beforeEach(() => {
      kind.set('user');
      access.set({ storage: 'server', canReplace: true });
      answer.mockReset();
      signInCheck.takeAgreement.mockReset().mockReturnValue(false);
      openStartFreshDialog.mockReset();
      openUnsupportedConfigurationDialog.mockReset();
      config.visitFresh.mockReset().mockResolvedValue(undefined);
    });

    it('starts fresh when the user chooses to, and hands over the old one to keep a copy', async () => {
      answer.mockResolvedValue(true);

      await startFresh();
      expect(openStartFreshDialog).toHaveBeenCalledWith(why, 'server', true);
      expect(config.resetConfiguration).not.toHaveBeenCalled();

      expect(await save()).toBe(true);
      expect(config.resetConfiguration).toHaveBeenCalledWith(true, document);
    });

    it.each(['user', 'anonymous'] as const)('changes nothing when they cancel (%s)', async who => {
      kind.set(who);
      answer.mockResolvedValue(false);

      await startFresh();

      expect(next).toBe('canceled');
      expect(config.resetConfiguration).not.toHaveBeenCalled();
    });

    it('does not ask again who agreed at the sign-in', async () => {
      signInCheck.takeAgreement.mockReturnValue(true);

      await startFresh();
      await save();

      expect(signInCheck.takeAgreement).toHaveBeenCalledWith('user:skipper');
      expect(openStartFreshDialog).not.toHaveBeenCalled();
      expect(config.resetConfiguration).toHaveBeenCalledWith(true, document);
    });

    it.each(['device', 'open'] as const)('offers to try again after Cancel when nobody else can sign in (%s)', async who => {
      kind.set(who);
      answer.mockResolvedValueOnce(false).mockResolvedValueOnce(true);

      await startFresh();

      expect(openUnsupportedConfigurationDialog).toHaveBeenCalledWith(expect.arrayContaining([why]), 'Try again');
      expect(next).toBe('again');
    });

    it('asks nothing more once someone else took over while the question waited', async () => {
      kind.set('device');
      answer.mockImplementationOnce(async () => { identity.set('user:crew'); return false; });

      await startFresh();
      identity.set('user:skipper');

      expect(openUnsupportedConfigurationDialog).not.toHaveBeenCalled();
      expect(next).toBe('canceled');
    });

    it('tells a read-only user, who has nothing to replace, and shows a fresh one for the visit', async () => {
      access.set({ storage: 'server-read-only', canReplace: false });
      answer.mockResolvedValue(true);

      await startFresh();
      expect(await save()).toBe(true);

      expect(openUnsupportedConfigurationDialog).toHaveBeenCalledWith(expect.arrayContaining([why]), 'OK');
      expect(config.visitFresh).toHaveBeenCalledOnce();
      expect(config.resetConfiguration).not.toHaveBeenCalled();
    });
  });
});
