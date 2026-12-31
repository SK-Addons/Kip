import { Location } from '@angular/common';
import { signal } from '@angular/core';
import { Router } from '@angular/router';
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
import { IdleLoaderService } from '../platform/idle-loader.service';
import { DialogService } from '../ui/dialog.service';
import { SignalKDeltaService } from '../signalk/signalk-delta.service';
import { AuthenticationService } from './authentication.service';
import { SignInCheckService } from './sign-in-check.service';
import { StartupProblem, StartupRetryService } from './startup-retry.service';
import { SessionStartService } from './session-start.service';
import { ConfigurationUpgradeService } from '../config/upgrade/configuration-upgrade.service';
import { WidgetService } from '../widget/widget.service';
import type { Dashboard } from '../dashboard/dashboard.service';

const widget = (type: string) => ({ props: { widgetProperties: { type, uuid: type, config: {} } } });
const TWO_DASHBOARDS = [
  { id: 'first', configuration: [widget('widget-text')] }, { id: 'second', configuration: [widget('widget-numeric')] }
] as Dashboard[];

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
  const config = {
    loadForSession: vi.fn(), startFresh: vi.fn(), replaceDocument: vi.fn(), visitFresh: vi.fn(), load: vi.fn(), access,
    dashboards: signal<Dashboard[]>([]), keptBrowserConfig: vi.fn(), keepBrowserConfig: vi.fn(), templatesToUpgrade: vi.fn(), upgradeTemplates: vi.fn()
  };
  const upgrade = { includeTemplates: vi.fn() };
  const signInCheck = { takeAgreement: vi.fn<(identity: string) => boolean>() };
  const openStartFreshDialog = vi.fn();
  const openUnsupportedConfigurationDialog = vi.fn();
  const openUpgradeDialog = vi.fn();
  const openReadOnlyUpgradeDialog = vi.fn();
  const openTemplatesUpgradeDialog = vi.fn();
  /** The dialogs are only passed on: the answers are given here. */
  const answer = vi.fn<() => Promise<boolean>>();
  /** Tries a step again until it gives something, as the startup does. */
  const untilDone = vi.fn(async <T>(step: () => Promise<T>): Promise<T> => {
    for (;;) {
      try {
        return await step();
      } catch (error) {
        if (!(error instanceof StartupProblem)) throw error;
      }
    }
  });
  const datasets = { waitUntilReady: vi.fn() };
  const preload = vi.fn<(selectors: readonly string[]) => void>();
  const preloadAllWhenIdle = vi.fn<(first: readonly string[]) => void>();
  const idleLoad = vi.fn();
  const router = { navigated: false };
  const path = vi.fn<() => string>();

  const startWith = (outcome: TSessionStartOutcome): SessionStartService => {
    startSession.mockResolvedValue(outcome);
    return TestBed.inject(SessionStartService);
  };

  beforeEach(() => {
    startSession = vi.fn<(parts: ISessionStartParts) => Promise<TSessionStartOutcome>>();
    settingsSynced = vi.fn<() => void>();
    preload.mockClear();
    preloadAllWhenIdle.mockClear();
    idleLoad.mockClear();
    router.navigated = false;
    openFirstStartDialog = vi.fn();
    config.startFresh.mockReset().mockResolvedValue(true);
    config.replaceDocument.mockReset().mockResolvedValue(true);
    config.keptBrowserConfig.mockReset().mockResolvedValue(null);
    config.keepBrowserConfig.mockReset().mockResolvedValue(true);
    config.templatesToUpgrade.mockReset().mockResolvedValue([]);
    config.upgradeTemplates.mockReset().mockResolvedValue('ok');
    upgrade.includeTemplates.mockClear();
    openTemplatesUpgradeDialog.mockClear();
    isDeviceSession.set(false);
    TestBed.configureTestingModule({
      providers: [
        { provide: AppNetworkInitService, useValue: { startSession, endSession } },
        { provide: ConfigService, useValue: config },
        { provide: DatasetStreamService, useValue: datasets },
        { provide: SignalKDeltaService, useValue: {} },
        { provide: DataService, useValue: {} },
        { provide: AuthenticationService, useValue: { isDeviceSession, identity, session } },
        { provide: DialogService, useValue: { openFirstStartDialog, openStartFreshDialog, openUnsupportedConfigurationDialog, openUpgradeDialog, openReadOnlyUpgradeDialog, openTemplatesUpgradeDialog } },
        { provide: ConfigurationUpgradeService, useValue: upgrade },
        { provide: StartupRetryService, useValue: { answer, untilDone } },
        { provide: SignInCheckService, useValue: signInCheck },
        { provide: WidgetService, useValue: { preload, preloadAllWhenIdle } },
        { provide: IdleLoaderService, useValue: { load: idleLoad } },
        { provide: Location, useValue: { path } },
        { provide: Router, useValue: router },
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

  it('loads the widgets of the dashboard about to open once the configuration is read, those in its groups included', async () => {
    config.dashboards.set([
      { id: 'first', configuration: [widget('widget-text')] },
      { id: 'second', configuration: [{ ...widget('group-widget'), subGridOpts: { children: [widget('widget-numeric')] } }] }
    ] as Dashboard[]);
    path.mockReturnValue('/dashboard/1');
    await startWith('start').start();
    expect(preload).not.toHaveBeenCalled();

    startSession.mock.calls[0][0].configurationReady();

    expect(preload).toHaveBeenCalledExactlyOnceWith(['group-widget', 'widget-numeric']);
  });

  it.each([['/dashboard/1', ['widget-text']], ['/options/units', []]])('loads what opens after a change of user on %s: the first dashboard, or nothing', async (address, expected) => {
    config.dashboards.set(TWO_DASHBOARDS);
    path.mockReturnValue(address);
    router.navigated = true;
    await startWith('start').start();

    startSession.mock.calls[0][0].configurationReady();

    expect(preload).toHaveBeenCalledExactlyOnceWith(expected);
  });

  it('leaves the other widgets and their options to the idle loader once the session starts', async () => {
    config.dashboards.set(TWO_DASHBOARDS);

    await startWith('start').start();

    expect(preloadAllWhenIdle).toHaveBeenCalledExactlyOnceWith(['widget-text', 'widget-numeric']);
    expect(idleLoad).toHaveBeenCalledOnce();
  });

  it('loads nothing ahead when nothing opens for the user', async () => {
    await startWith('refused').start();

    expect(preloadAllWhenIdle).not.toHaveBeenCalled();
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
      if (browserDashboards) config.keptBrowserConfig.mockResolvedValue({ app: { configVersion: 13 }, theme: null, dashboards: [{ id: 'kept', configuration: [] }] });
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

      expect(config.keepBrowserConfig).toHaveBeenCalledWith(expect.objectContaining({ dashboards: [{ id: 'kept', configuration: [] }] }));
      expect(config.startFresh).not.toHaveBeenCalled();
    });

    it('D7 starts fresh, from the template else blank, when the user does not keep them, or nothing was asked', async () => {
      await firstStart(false, true);

      expect(config.replaceDocument).not.toHaveBeenCalled();
      expect(config.startFresh).toHaveBeenCalled();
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
      await vi.waitFor(() => expect(openFirstStartDialog).toHaveBeenCalled());

      identity.set('user:crew');
      answer.next(false);
      await started;
      identity.set('user:skipper');

      expect(config.startFresh).not.toHaveBeenCalled();
      expect(saved).toBe(true);
    });

    it('tells the startup when the configuration it gives could not be saved', async () => {
      config.startFresh.mockResolvedValue(false);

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
      expect(config.startFresh).not.toHaveBeenCalled();
      expect(config.replaceDocument).not.toHaveBeenCalled();
    });

    it('asks, and goes on with the upgrade', async () => {
      await olderFound(true, true);

      expect(openUpgradeDialog).toHaveBeenCalledWith('server', true);
      expect(next).toBe('upgrade');
    });

    it.each([undefined, true] as const)('R4 starts fresh when asked to: it stays as it was where an older KIP left it (previous file: %s)', async previousFile => {
      await olderFound(false, previousFile);
      if (typeof next === 'function') await next();

      expect(config.startFresh).toHaveBeenCalledExactlyOnceWith(true);
      expect(openTemplatesUpgradeDialog).not.toHaveBeenCalled();
    });

    it('says the original stays in this browser', async () => {
      access.set({ storage: 'browser', canReplace: true });
      answer.mockReset().mockResolvedValue(true);
      startSession.mockImplementation(async parts => {
        next = await parts.olderFound({ kind: 'older', document, earlier: true });
        return 'start';
      });

      await TestBed.inject(SessionStartService).start();

      expect(openUpgradeDialog).toHaveBeenCalledWith('browser', true);
    });

    it('says no copy stays of a browser profile of an older version, which the upgrade replaces', async () => {
      access.set({ storage: 'browser', canReplace: true });
      answer.mockReset().mockResolvedValue(true);
      startSession.mockImplementation(async parts => {
        next = await parts.olderFound({ kind: 'older', document, profile: { id: 'p-1', name: 'Mine' } });
        return 'start';
      });

      await TestBed.inject(SessionStartService).start();

      expect(openUpgradeDialog).toHaveBeenCalledWith('browser', false);
    });

    describe('CF-U1 an admin, with Global\'s configurations not made templates yet', () => {
      beforeEach(() => config.templatesToUpgrade.mockResolvedValue(['shared']));

      it.each([[true, true], [true, false], [false, true], [false, false]])('asks a second time, for Global (upgrade: %s, templates: %s)', async (own, templates) => {
        answer.mockReset().mockResolvedValueOnce(own).mockResolvedValueOnce(templates);
        startSession.mockImplementation(async parts => {
          next = await parts.olderFound({ kind: 'older', document, previousFile: true });
          return 'start';
        });

        await TestBed.inject(SessionStartService).start();
        if (typeof next === 'function') expect(await next()).toBe(true);

        expect(openTemplatesUpgradeDialog).toHaveBeenCalledOnce();
        expect(next === 'upgrade').toBe(own);
        // An accepted upgrade makes them on its screen; Start fresh makes them before it saves.
        expect(upgrade.includeTemplates).toHaveBeenCalledTimes(own && templates ? 1 : 0);
        expect(config.upgradeTemplates).toHaveBeenCalledTimes(!own && templates ? 1 : 0);
        expect(config.startFresh).toHaveBeenCalledTimes(own ? 0 : 1);
      });

      it('asks once Global can be read: the question does not come back after this start', async () => {
        config.templatesToUpgrade.mockReset().mockResolvedValueOnce(null).mockResolvedValue(['shared']);
        answer.mockReset().mockResolvedValue(true);
        startSession.mockImplementation(async parts => {
          next = await parts.olderFound({ kind: 'older', document, previousFile: true });
          return 'start';
        });

        await TestBed.inject(SessionStartService).start();

        expect(config.templatesToUpgrade).toHaveBeenCalledTimes(2);
        expect(openTemplatesUpgradeDialog).toHaveBeenCalledOnce();
      });

      it('does not start fresh when the templates could not be made: the startup tries again', async () => {
        answer.mockReset().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
        config.upgradeTemplates.mockResolvedValue('failed');
        startSession.mockImplementation(async parts => {
          next = await parts.olderFound({ kind: 'older', document, previousFile: true });
          return 'start';
        });

        await TestBed.inject(SessionStartService).start();

        expect(typeof next === 'function' && await next()).toBe(false);
        expect(config.startFresh).not.toHaveBeenCalled();
      });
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

    it('starts fresh when the user chooses to', async () => {
      answer.mockResolvedValue(true);

      await startFresh();
      expect(openStartFreshDialog).toHaveBeenCalledWith(why, true);
      expect(config.startFresh).not.toHaveBeenCalled();

      expect(await save()).toBe(true);
      expect(config.startFresh).toHaveBeenCalledWith(true);
    });

    it.each(['user', 'anonymous'] as const)('changes nothing when they cancel (%s)', async who => {
      kind.set(who);
      answer.mockResolvedValue(false);

      await startFresh();

      expect(next).toBe('canceled');
      expect(config.startFresh).not.toHaveBeenCalled();
    });

    it('does not ask again who agreed at the sign-in', async () => {
      signInCheck.takeAgreement.mockReturnValue(true);

      await startFresh();
      await save();

      expect(signInCheck.takeAgreement).toHaveBeenCalledWith('user:skipper');
      expect(openStartFreshDialog).not.toHaveBeenCalled();
      expect(config.startFresh).toHaveBeenCalledWith(true);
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
      expect(config.startFresh).not.toHaveBeenCalled();
    });
  });
});
