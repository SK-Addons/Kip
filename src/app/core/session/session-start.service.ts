import { DestroyRef, inject, Injector, Service } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { keptBrowserConfig } from '../config/config-targets';
import type { TConfigLoad } from '../config/config-loader';
import { ConfigService } from '../config/config.service';
import { upgradeConfig } from '../config/upgrade/upgrade-config.util';
import { SettingsSyncService } from '../config/settings-sync.service';
import { AppNetworkInitService, TOlderConfig, TSessionStartOutcome } from './app-network-init.service';
import { DataService } from '../data/data.service';
import { DatasetStreamService } from '../history/dataset-stream.service';
import { DialogService } from '../ui/dialog.service';
import { SignalKDeltaService } from '../signalk/signalk-delta.service';
import { AuthenticationService } from './authentication.service';
import { SignInCheckService } from './sign-in-check.service';
import { StartupRetryService } from './startup-retry.service';

/**
 * Starts the user's session: the session's part of the startup (`AppNetworkInitService.startSession()`), with the
 * first start of a user or device that has no configuration yet, then the handoff of the user's settings to the
 * sounds and the screen.
 *
 * @example const outcome = await session.get(SessionStartService).start();
 */
@Service({ autoProvided: false })
export class SessionStartService {
  private readonly startup = inject(AppNetworkInitService);
  private readonly config = inject(ConfigService);
  private readonly datasets = inject(DatasetStreamService);
  private readonly auth = inject(AuthenticationService);
  private readonly dialog = inject(DialogService);
  private readonly injector = inject(Injector);
  private readonly retry = inject(StartupRetryService);
  private readonly signInCheck = inject(SignInCheckService);

  /** Whom the session is for: the service is created with it. */
  private readonly identity = this.auth.identity();

  constructor() {
    // The live data follow the server before the stream opens.
    inject(SignalKDeltaService);
    inject(DataService);
    inject(DestroyRef).onDestroy(() => this.startup.endSession());
  }

  /**
   * Starts the session.
   *
   * @returns 'refused' or 'canceled' when nothing opens for this user or device. Else 'start'.
   * @example if (await sessionStart.start() !== 'start') askToSignInAgain();
   */
  public async start(): Promise<TSessionStartOutcome> {
    const outcome = await this.startup.startSession({
      config: this.config,
      firstStart: () => this.firstStart(),
      olderFound: found => this.olderFound(found),
      startFresh: found => this.startFresh(found),
      datasets: this.datasets
    });
    // The configuration is read: the sounds and the screen start with the user's settings.
    if (outcome === 'start') this.injector.get(SettingsSyncService);
    return outcome;
  }

  /**
   * First start of a signed-in user or device that has no configuration on the server yet (C2, C6), during the
   * startup: the session opens on the configuration it gives. With dashboards in this browser, KIP asks whether to
   * keep them; otherwise it starts from the admin's default configuration template, else from its blank configuration.
   *
   * @returns How to save the configuration it gives: false when it could not be. The question is asked once, the save
   *   can be tried again.
   */
  private async firstStart(): Promise<() => Promise<boolean>> {
    const keep = await firstValueFrom(this.dialog.openFirstStartDialog({
      browserConfig: keptBrowserConfig() !== null,
      device: this.auth.isDeviceSession()
    }));
    // Someone else took over while the question waited: the answer is not theirs, and their own session starts next.
    if (this.auth.identity() !== this.identity) return () => Promise.resolve(true);
    const kept = keep ? keptBrowserConfig() : null;
    return () => kept ? this.config.replaceDocument(kept, true) : this.config.resetConfiguration(true);
  }

  /**
   * What to do about the configuration of an older KIP (E9). An accepted upgrade goes on once the session shows, on its
   * upgrade screen. Starting fresh keeps a copy of it, unless the older KIP's file does. A read-only session saves
   * nothing: it takes a converted copy, or a fresh configuration, for the visit.
   */
  private async olderFound({ document, previousFile }: TOlderConfig): Promise<(() => Promise<boolean>) | 'upgrade'> {
    const { canReplace, storage } = this.config.access();
    if (!canReplace) {
      const convert = await this.retry.answer(this.dialog.openReadOnlyUpgradeDialog());
      return async () => {
        if (convert) this.config.load(upgradeConfig(document));
        else await this.config.visitFresh();
        return true;
      };
    }
    const place = storage === 'browser' ? 'browser' : 'server';
    if (await this.retry.answer(this.dialog.openUpgradeDialog(place, previousFile === true))) return 'upgrade';
    return () => this.config.resetConfiguration(true, previousFile ? undefined : document);
  }

  /**
   * What to do about a configuration KIP cannot use (R4): the user chooses to start fresh, with a copy of it kept, or
   * to change nothing. A read-only session has nothing to replace: it is told, and shown a fresh one for the visit.
   */
  private async startFresh({ why, document }: Extract<TConfigLoad, { kind: 'unusable' }>): Promise<(() => Promise<boolean>) | 'canceled' | 'again'> {
    const { canReplace, storage } = this.config.access();
    if (!canReplace) {
      await this.retry.answer(this.dialog.openUnsupportedConfigurationDialog([why, 'KIP shows a new one for this visit.'], 'OK'));
      return async () => { await this.config.visitFresh(); return true; };
    }
    const startFresh = (): Promise<boolean> => this.config.resetConfiguration(true, document);
    if (this.signInCheck.takeAgreement(this.identity)) return startFresh;
    if (await this.retry.answer(this.dialog.openStartFreshDialog(why, storage === 'browser' ? 'browser' : 'server', true))) return startFresh;
    const { kind } = this.auth.session();
    // Also when someone else took over while the question waited: their own session starts next.
    if (this.auth.identity() !== this.identity || (kind !== 'device' && kind !== 'open')) return 'canceled';
    // Nobody else can sign in from here: the display waits for its configuration to be repaired.
    await this.retry.answer(this.dialog.openUnsupportedConfigurationDialog([why, 'KIP changed nothing, and cannot start with it.'], 'Try again'));
    return 'again';
  }
}
