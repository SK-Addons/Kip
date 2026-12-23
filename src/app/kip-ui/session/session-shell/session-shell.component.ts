import { Component, DestroyRef, ElementRef, effect, inject, untracked, viewChild } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { RouterOutlet } from '@angular/router';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { firstValueFrom } from 'rxjs';
import { AuthenticationService } from '../../../core/session/authentication.service';
import { keptBrowserConfig } from '../../../core/config/config-targets';
import { isAutoUpgradable } from '../../../core/config/config-file';
import { ConfigService } from '../../../core/config/config.service';
import { ConfigurationUpgradeService } from '../../../core/config-upgrade/configuration-upgrade.service';
import { AppNetworkInitService, IBootstrapIssue } from '../../../core/services/app-initNetwork.service';
import { DashboardHistorySeriesSyncService } from '../../../core/services/dashboard-history-series-sync.service';
import { DashboardService } from '../../../core/services/dashboard.service';
import { DatasetStreamService } from '../../../core/services/dataset-stream.service';
import { DialogService } from '../../../core/services/dialog.service';
import { NotificationOverlayService } from '../../../core/services/notification-overlay.service';
import { NotificationsService } from '../../../core/services/notifications.service';
import { RemoteDashboardsService } from '../../../core/services/remote-dashboards.service';
import { ShortcutsService } from '../../../core/services/shortcuts.service';
import { SidebarsService } from '../../../core/services/sidebars.service';
import { GestureDirective } from '../../../core/directives/gesture.directive';
import { MenuActionsComponent } from '../../menus/menu-actions/menu-actions.component';
import { MenuNotificationsComponent } from '../../menus/menu-notifications/menu-notifications.component';
import { firstStartPrompt } from '../first-start-prompt';

/** Time the notifications side bar takes to close: the alarm badge opens after it. */
const BADGE_OPEN_DELAY_MS = 300;

/**
 * What KIP shows for the user's session: the side bars, the pages and dashboards, the configuration upgrade, the
 * first start's question and the alarm badge. It starts the session's services that always run (datasets, history
 * series, remote control, notifications, shortcuts).
 *
 * The parent route of every page: what the session shows lives and ends with it.
 */
@Component({
  selector: 'kip-session-shell',
  templateUrl: './session-shell.component.html',
  styleUrl: './session-shell.component.scss',
  imports: [MenuNotificationsComponent, MenuActionsComponent, RouterOutlet, MatSidenavModule, GestureDirective, MatProgressSpinnerModule]
})
export class SessionShellComponent {
  private readonly auth = inject(AuthenticationService);
  private readonly config = inject(ConfigService);
  private readonly appNetworkInit = inject(AppNetworkInitService);
  private readonly dashboard = inject(DashboardService);
  private readonly dialog = inject(DialogService);
  private readonly notificationOverlay = inject(NotificationOverlayService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly sidebars = inject(SidebarsService);
  protected readonly upgrade = inject(ConfigurationUpgradeService);

  private readonly upgradeMessagesRef = viewChild<ElementRef<HTMLUListElement> | undefined>('upgradeMessages');
  private readonly notificationsInfo = toSignal(inject(NotificationsService).observerNotificationsInfo());
  private readonly bootstrapIssue = toSignal(this.appNetworkInit.bootstrapIssue$, { initialValue: { reason: 'none' } as IBootstrapIssue });
  private upgradeShown = false;
  private missingConfigPromptShown = false;
  private scheduledBadgeOpen: number | null = null;

  constructor() {
    // The session's services that always run, whatever the page.
    inject(DashboardHistorySeriesSyncService);
    inject(DatasetStreamService);
    inject(RemoteDashboardsService);
    inject(ShortcutsService);

    effect(() => {
      if (this.config.status() !== 'upgrade-required') return;
      const liveVersion = untracked(this.config.document)?.app?.configVersion;
      if (isAutoUpgradable(liveVersion)) untracked(() => void this.upgrade.runUpgrade(liveVersion));
      if (!liveVersion && !this.upgradeShown) {
        this.upgradeShown = true;
        this.dialog.openFrameDialog({ title: 'Upgrade Instructions', component: 'upgrade-config' }, true)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe();
      }
    });

    // The upgrade's messages stay scrolled to the last one.
    effect(() => {
      const messages = this.upgrade.messages();
      const list = this.upgradeMessagesRef()?.nativeElement;
      if (this.upgrade.upgrading() && messages.length && list) list.scrollTop = list.scrollHeight;
    });

    // The alarm badge shows on a dashboard out of edit mode while alarms are active, and never over the
    // notifications side bar: it opens once the bar has finished closing.
    effect(() => {
      const showBadge = this.dashboard.isDashboardPage() && !this.dashboard.isEditMode() && (this.notificationsInfo()?.alarmCount ?? 0) > 0;
      if (this.sidebars.notificationsOpen() || !showBadge) {
        this.cancelBadgeOpen();
        this.notificationOverlay.close();
        return;
      }
      this.scheduledBadgeOpen ??= window.setTimeout(() => {
        this.scheduledBadgeOpen = null;
        this.notificationOverlay.open();
      }, BADGE_OPEN_DELAY_MS);
    });
    // The session ends: its badge goes with it.
    this.destroyRef.onDestroy(() => {
      this.cancelBadgeOpen();
      this.notificationOverlay.close();
    });

    effect(() => {
      const issue = this.bootstrapIssue();
      if (issue.reason !== 'missing-shared-config' || this.missingConfigPromptShown) return;
      this.missingConfigPromptShown = true;
      void this.startOnServer(issue.legacyUpgradeAvailable === true);
    });

    // The first start's answer gave a configuration (kept, fresh or upgraded): KIP goes on without restarting.
    effect(() => {
      if (this.config.status() !== 'ready' || this.bootstrapIssue().reason !== 'missing-shared-config') return;
      untracked(() => this.appNetworkInit.completeFirstStart());
    });
  }

  /**
   * First start of a signed-in user or device that has no configuration on the server yet. With a choice
   * to make (an older KIP configuration, or dashboards in this browser), KIP asks; otherwise it starts
   * from the admin's default configuration template, else from its blank configuration.
   */
  private async startOnServer(olderConfig: boolean): Promise<void> {
    const question = firstStartPrompt({
      olderConfig,
      browserConfig: keptBrowserConfig() !== null,
      device: this.auth.isDeviceSession()
    });
    const keep = question !== null && await firstValueFrom(this.dialog.openChoiceDialog(question));
    if (keep && olderConfig) {
      void this.upgrade.runUpgrade();
    } else if (keep) {
      const kept = keptBrowserConfig();
      if (kept) void this.config.replaceDocument(kept);
    } else {
      void this.config.resetConfiguration();
    }
  }

  private cancelBadgeOpen(): void {
    if (this.scheduledBadgeOpen === null) return;
    clearTimeout(this.scheduledBadgeOpen);
    this.scheduledBadgeOpen = null;
  }
}
