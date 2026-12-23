import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfigService } from '../config/config.service';
import { SettingsSyncService } from '../config/settings-sync.service';
import { ConfigurationUpgradeService } from '../config-upgrade/configuration-upgrade.service';
import { AppNetworkInitService, ISessionStartParts, TSessionStartOutcome } from '../services/app-initNetwork.service';
import { DataService } from '../services/data.service';
import { DatasetStreamService } from '../services/dataset-stream.service';
import { DialogService } from '../services/dialog.service';
import { SignalKDeltaService } from '../services/signalk-delta.service';
import { AuthenticationService } from './authentication.service';
import { SessionStartService } from './session-start.service';

describe('SessionStartService', () => {
  let startSession: ReturnType<typeof vi.fn<(parts: ISessionStartParts) => Promise<TSessionStartOutcome>>>;
  let settingsSynced: ReturnType<typeof vi.fn<() => void>>;
  let openFirstStartDialog: ReturnType<typeof vi.fn>;
  let runUpgrade: ReturnType<typeof vi.fn>;
  const endSession = vi.fn();
  const isDeviceSession = signal(false);
  const identity = signal('user:skipper');
  const config = { loadForSession: vi.fn(), resetConfiguration: vi.fn(), replaceDocument: vi.fn() };
  const datasets = { waitUntilReady: vi.fn() };

  const startWith = (outcome: TSessionStartOutcome): SessionStartService => {
    startSession.mockResolvedValue(outcome);
    return TestBed.inject(SessionStartService);
  };

  beforeEach(() => {
    startSession = vi.fn<(parts: ISessionStartParts) => Promise<TSessionStartOutcome>>();
    settingsSynced = vi.fn<() => void>();
    openFirstStartDialog = vi.fn();
    runUpgrade = vi.fn().mockResolvedValue(undefined);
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
        { provide: AuthenticationService, useValue: { isDeviceSession, identity } },
        { provide: DialogService, useValue: { openFirstStartDialog } },
        { provide: ConfigurationUpgradeService, useValue: { runUpgrade } },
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
    const firstStart = async (olderConfig: boolean, answer: boolean, browserDashboards = false): Promise<void> => {
      // A browser used without an account keeps its dashboards.
      if (browserDashboards) {
        localStorage.setItem('appConfig', JSON.stringify({ configVersion: 13 }));
        localStorage.setItem('dashboardsConfig', JSON.stringify([{ id: 'kept', configuration: [] }]));
      }
      openFirstStartDialog.mockReturnValue(of(answer));
      startSession.mockImplementation(async parts => {
        saved = await parts.firstStart(olderConfig);
        return 'start';
      });
      await TestBed.inject(SessionStartService).start();
    };

    it('asks with what KIP found: an older configuration, this browser\'s dashboards, a device', async () => {
      isDeviceSession.set(true);

      await firstStart(false, false, true);

      expect(openFirstStartDialog).toHaveBeenCalledWith({ olderConfig: false, browserConfig: true, device: true });
    });

    it('upgrades an older KIP configuration when the user accepts', async () => {
      await firstStart(true, true);

      expect(runUpgrade).toHaveBeenCalled();
      expect(config.resetConfiguration).not.toHaveBeenCalled();
    });

    it('starts fresh when the user does not upgrade', async () => {
      await firstStart(true, false);

      expect(runUpgrade).not.toHaveBeenCalled();
      expect(config.resetConfiguration).toHaveBeenCalled();
    });

    it('C2/C6 keeps the dashboards of this browser when asked', async () => {
      await firstStart(false, true, true);

      expect(config.replaceDocument).toHaveBeenCalledWith(expect.objectContaining({ dashboards: [{ id: 'kept', configuration: [] }] }));
      expect(config.resetConfiguration).not.toHaveBeenCalled();
    });

    it('D7 starts fresh, from the template else blank, when the user does not keep them, or nothing was asked', async () => {
      await firstStart(false, false, true);

      expect(config.replaceDocument).not.toHaveBeenCalled();
      expect(config.resetConfiguration).toHaveBeenCalled();
      expect(saved).toBe(true);
    });

    it('saves nothing when someone else signed in while the question waited', async () => {
      const answer = new Subject<boolean>();
      openFirstStartDialog.mockReturnValue(answer);
      startSession.mockImplementation(async parts => {
        saved = await parts.firstStart(true);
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

      await firstStart(false, false);

      expect(saved).toBe(false);
    });
  });
});
