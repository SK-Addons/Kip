import { DestroyRef, inject, Injector, Service } from '@angular/core';
import { Location } from '@angular/common';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import type { TConfigLoad } from '../config/config-loader';
import { ConfigService } from '../config/config.service';
import { upgradeConfig } from '../config/upgrade/upgrade-config.util';
import { ConfigurationUpgradeService } from '../config/upgrade/configuration-upgrade.service';
import { SettingsSyncService } from '../config/settings-sync.service';
import { AppNetworkInitService, CONFIGURATION_NOT_READ, TOlderConfig, TSessionStartOutcome } from './app-network-init.service';
import { openingDashboard } from '../dashboard/opening-dashboard.util';
import { widgetsOf } from '../dashboard/dashboard-widgets.util';
import { DataService } from '../data/data.service';
import { DatasetStreamService } from '../history/dataset-stream.service';
import { IdleLoaderService, LoadOrder } from '../platform/idle-loader.service';
import { DialogService, importOptionsForm } from '../ui/dialog.service';
import { SignalKDeltaService } from '../signalk/signalk-delta.service';
import { AuthenticationService } from './authentication.service';
import { SignInCheckService } from './sign-in-check.service';
import { StartupProblem, StartupRetryService } from './startup-retry.service';
import { WidgetService } from '../widget/widget.service';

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
  private readonly widgets = inject(WidgetService);
  private readonly location = inject(Location);
  private readonly router = inject(Router);
  private readonly idle = inject(IdleLoaderService);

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
      configurationReady: () => this.preloadWidgets(),
      datasets: this.datasets
    });
    // The configuration is read: the sounds and the screen start with the user's settings.
    if (outcome === 'start') {
      this.injector.get(SettingsSyncService);
      this.preloadTheRest();
    }
    return outcome;
  }

  /**
   * Loads the code of the widgets of the dashboard about to open while the history loads, instead of once its cards
   * are drawn. The startup does not wait for it. A session that takes the place of another on a dashboard opens the
   * first one (`SessionScopeService`), whatever the address still says.
   */
  private preloadWidgets(): void {
    const dashboards = this.config.dashboards();
    const addressed = openingDashboard(this.location.path(), dashboards);
    const dashboard = addressed && this.router.navigated ? dashboards[0] : addressed;
    this.widgets.preload(widgetsOf(dashboard?.configuration).map(widget => widget.type));
  }

  /** Once KIP is idle, loads the code of the other widgets, those of the user's dashboards first, and of their options. */
  private preloadTheRest(): void {
    const used = this.config.dashboards().flatMap(({ configuration }) => widgetsOf(configuration)).map(widget => widget.type);
    this.widgets.preloadAllWhenIdle(used);
    void this.idle.load(importOptionsForm, LoadOrder.Rest);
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
    const browserConfig = await this.config.keptBrowserConfig();
    const keep = await firstValueFrom(this.dialog.openFirstStartDialog({
      browserConfig: browserConfig !== null,
      device: this.auth.isDeviceSession()
    }));
    // Someone else took over while the question waited: the answer is not theirs, and their own session starts next.
    if (this.auth.identity() !== this.identity) return () => Promise.resolve(true);
    const kept = keep ? browserConfig : null;
    return () => kept ? this.config.keepBrowserConfig(kept) : this.config.startFresh(true);
  }

  /**
   * What to do about the configuration of an older KIP (E9, CF-U1): Upgrade or Start fresh, then for an admin the same
   * about Global's configurations, when some are not templates yet. An accepted upgrade goes on once the session
   * shows, on its upgrade screen. Starting fresh replaces it; it stays as it was where the older KIP left it. A
   * read-only session saves nothing: it takes a converted copy, or a fresh configuration, for the visit.
   */
  private async olderFound({ document, previousFile, earlier }: TOlderConfig): Promise<(() => Promise<boolean>) | 'upgrade'> {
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
    // The older KIP's file, or the keys this browser kept before profiles, are never written.
    const upgrade = await this.retry.answer(this.dialog.openUpgradeDialog(place, previousFile === true || earlier === true));
    // Not known now: asked once the server answers, since the question does not come back after this start.
    const left = await this.retry.untilDone(() => this.templatesToUpgrade(), () => undefined, this.identity);
    const templates = !!left?.length && await this.retry.answer(this.dialog.openTemplatesUpgradeDialog());
    if (upgrade) {
      if (templates) this.injector.get(ConfigurationUpgradeService).includeTemplates();
      return 'upgrade';
    }
    // Tried again after a failure: the templates already made are left out.
    return async () => (!templates || await this.config.upgradeTemplates(() => undefined) === 'ok') && this.config.startFresh(true);
  }

  /** Global's configurations of an older KIP that are not templates yet, for an admin; a read that failed is tried again. */
  private async templatesToUpgrade(): Promise<string[]> {
    const left = await this.config.templatesToUpgrade();
    if (!left) throw new StartupProblem(CONFIGURATION_NOT_READ);
    return left;
  }

  /**
   * What to do about a configuration KIP cannot use (R4): the user chooses to start fresh, which replaces the
   * profiles, or to change nothing. A read-only session has nothing to replace: it is told, and shown a fresh one for the visit.
   */
  private async startFresh({ why }: Extract<TConfigLoad, { kind: 'unusable' }>): Promise<(() => Promise<boolean>) | 'canceled' | 'again'> {
    if (!this.config.access().canReplace) {
      await this.retry.answer(this.dialog.openUnsupportedConfigurationDialog([why, 'KIP shows a new one for this visit.'], 'OK'));
      return async () => { await this.config.visitFresh(); return true; };
    }
    const startFresh = (): Promise<boolean> => this.config.startFresh(true);
    if (this.signInCheck.takeAgreement(this.identity)) return startFresh;
    if (await this.retry.answer(this.dialog.openStartFreshDialog(why, true))) return startFresh;
    const { kind } = this.auth.session();
    // Also when someone else took over while the question waited: their own session starts next.
    if (this.auth.identity() !== this.identity || (kind !== 'device' && kind !== 'open')) return 'canceled';
    // Nobody else can sign in from here: the display waits for its configuration to be repaired.
    await this.retry.answer(this.dialog.openUnsupportedConfigurationDialog([why, 'KIP changed nothing, and cannot start with it.'], 'Try again'));
    return 'again';
  }
}
