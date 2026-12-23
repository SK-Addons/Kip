import { inject, Injector, Service } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { keptBrowserConfig } from '../config/config-targets';
import { ConfigService } from '../config/config.service';
import { SettingsSyncService } from '../config/settings-sync.service';
import { ConfigurationUpgradeService } from '../config-upgrade/configuration-upgrade.service';
import { AppNetworkInitService, TStartupOutcome } from '../services/app-initNetwork.service';
import { DataService } from '../services/data.service';
import { DatasetStreamService } from '../services/dataset-stream.service';
import { DialogService } from '../services/dialog.service';
import { SignalKDeltaService } from '../services/signalk-delta.service';
import { AuthenticationService } from './authentication.service';

/**
 * Starts the user's session: the session's part of the startup (`AppNetworkInitService.startSession()`), with the
 * first start of a user or device that has no configuration yet, then the handoff of the user's settings to the
 * sounds and the screen.
 *
 * @example if (await inject(SessionStartService).start() === 'restart') holdTheApp();
 */
@Service({ autoProvided: false })
export class SessionStartService {
  private readonly startup = inject(AppNetworkInitService);
  private readonly config = inject(ConfigService);
  private readonly datasets = inject(DatasetStreamService);
  private readonly auth = inject(AuthenticationService);
  private readonly dialog = inject(DialogService);
  private readonly upgrade = inject(ConfigurationUpgradeService);
  private readonly injector = inject(Injector);

  constructor() {
    // The live data follow the server before the stream opens.
    inject(SignalKDeltaService);
    inject(DataService);
  }

  /**
   * Starts the session.
   *
   * @returns 'restart' when KIP restarts: the page is going away. Else 'start'.
   * @example if (await sessionStart.start() === 'restart') holdTheApp();
   */
  public async start(): Promise<TStartupOutcome> {
    const outcome = await this.startup.startSession({
      config: this.config,
      firstStart: olderConfig => this.firstStart(olderConfig),
      datasets: this.datasets
    });
    // The configuration is read: the sounds and the screen start with the user's settings.
    if (outcome !== 'restart') this.injector.get(SettingsSyncService);
    return outcome;
  }

  /**
   * First start of a signed-in user or device that has no configuration on the server yet (C2, C6), during the
   * startup: the session opens on the configuration it gives. With a choice to make (an older KIP configuration,
   * or dashboards in this browser), KIP asks; otherwise it starts from the admin's default configuration template,
   * else from its blank configuration. An accepted upgrade goes on once the session shows, on its upgrade screen.
   *
   * @returns False when the configuration could not be saved (the user was told).
   */
  private async firstStart(olderConfig: boolean): Promise<boolean> {
    const keep = await firstValueFrom(this.dialog.openFirstStartDialog({
      olderConfig,
      browserConfig: keptBrowserConfig() !== null,
      device: this.auth.isDeviceSession()
    }));
    if (keep && olderConfig) {
      void this.upgrade.runUpgrade();
      return true;
    }
    const kept = keep ? keptBrowserConfig() : null;
    return kept ? this.config.replaceDocument(kept) : this.config.resetConfiguration();
  }
}
