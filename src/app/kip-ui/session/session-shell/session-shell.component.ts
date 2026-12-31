import { Component, computed, DestroyRef, ElementRef, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { isAutoUpgradable } from '../../../core/config/config-file';
import { ConfigService } from '../../../core/config/config.service';
import { AuthenticationService } from '../../../core/session/authentication.service';
import { ToastService } from '../../../core/ui/toast.service';
import { ConfigurationUpgradeService } from '../../../core/config/upgrade/configuration-upgrade.service';
import { DashboardHistorySeriesSyncService } from '../../../core/history/dashboard-history-series-sync.service';
import { DashboardService } from '../../../core/dashboard/dashboard.service';
import { DatasetStreamService } from '../../../core/history/dataset-stream.service';
import { DialogService } from '../../../core/ui/dialog.service';
import { EmergenciesService } from '../../../core/notifications/emergencies.service';
import { NotificationOverlayService } from '../../../core/notifications/notification-overlay.service';
import { NotificationsService } from '../../../core/notifications/notifications.service';
import { RemoteDashboardsService } from '../../../core/dashboard/remote-dashboards.service';
import { InputInUseService } from '../../../core/input/input-in-use.service';
import { ShortcutsService } from '../../../core/input/shortcuts.service';
import { SidebarsService } from '../../../core/ui/sidebars.service';
import { GestureDirective } from '../../../core/input/gesture.directive';
import { MenuActionsComponent } from '../../menus/menu-actions/menu-actions.component';
import { MenuAlertsComponent } from '../../menus/menu-alerts/menu-alerts.component';
import { TemplateBannerComponent } from '../template-banner/template-banner.component';

/** Time the notifications side bar takes to close: the floating button opens after it. */
const BADGE_OPEN_DELAY_MS = 300;

/**
 * What KIP shows for the user's session: the side bars, the pages and dashboards, the configuration upgrade and
 * the floating button. It starts the session's services that always run (datasets, history
 * series, remote control, notifications, emergencies, shortcuts).
 */
@Component({
  selector: 'kip-session-shell',
  templateUrl: './session-shell.component.html',
  styleUrl: './session-shell.component.scss',
  imports: [MenuAlertsComponent, MenuActionsComponent, RouterOutlet, MatSidenavModule, GestureDirective, MatProgressSpinnerModule, TemplateBannerComponent]
})
export class SessionShellComponent {
  private readonly config = inject(ConfigService);
  private readonly dashboard = inject(DashboardService);
  private readonly dialog = inject(DialogService);
  private readonly notificationOverlay = inject(NotificationOverlayService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly input = inject(InputInUseService);
  protected readonly sidebars = inject(SidebarsService);
  protected readonly upgrade = inject(ConfigurationUpgradeService);
  /** The notifications side bar is on screen, its opening and closing included: it draws nothing the rest of the time. */
  protected readonly alertsShown = signal(false);

  /** A side bar is opened by touch: its panel takes the focus, and nothing in it shows one. */
  private readonly openedByTouch = computed(() => {
    // Read again each time a side bar opens or closes.
    this.sidebars.actionsOpen();
    this.sidebars.alertsOpen();
    return this.input.isTouch();
  });

  private readonly upgradeMessagesRef = viewChild<ElementRef<HTMLUListElement> | undefined>('upgradeMessages');
  private readonly countedNotifications = inject(NotificationsService).counted;
  private scheduledBadgeOpen: number | null = null;

  constructor() {
    // The session's services that always run, whatever the page.
    inject(DashboardHistorySeriesSyncService);
    inject(DatasetStreamService);
    inject(EmergenciesService);
    inject(RemoteDashboardsService);
    inject(ShortcutsService);

    effect(() => {
      if (this.config.status() !== 'upgrade-required') return;
      const liveVersion = untracked(this.config.document)?.app?.configVersion;
      if (isAutoUpgradable(liveVersion)) untracked(() => void this.upgrade.runUpgrade());
    });

    // Where no sign-in showed to tell it (E6).
    if (inject(AuthenticationService).consumeDeviceAccessEnded()) {
      inject(ToastService).announce('This device no longer has access. Request it again in Options › Connection, or sign in.');
    }

    // The whole configuration replaced while KIP shows it (another profile opened or uploaded, the demo, an upgrade): it opens on its first
    // dashboard. One replaced before (a first start) is the one the session opens with, on the page asked for.
    const openedWith = this.config.replaced();
    effect(() => {
      if (this.config.replaced() !== openedWith) untracked(() => this.dashboard.openFirst());
    });

    // The upgrade's messages stay scrolled to the last one.
    effect(() => {
      const messages = this.upgrade.messages();
      const list = this.upgradeMessagesRef()?.nativeElement;
      if (this.upgrade.upgrading() && messages.length && list) list.scrollTop = list.scrollHeight;
    });

    // The floating button shows on a dashboard out of edit mode while alarms are active, and never over the
    // notifications side bar: it opens once the bar has finished closing.
    effect(() => {
      const showBadge = this.dashboard.isDashboardPage() && !this.dashboard.isEditMode() && this.countedNotifications().length > 0;
      if (this.sidebars.alertsOpen() || !showBadge) {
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
  }

  /** Where the focus goes when a side bar opens: its main item (`cdkFocusInitial`), or its whole panel after a touch. */
  protected focusOf(panel: string): string {
    return this.openedByTouch() ? panel : 'first-tabbable';
  }

  private cancelBadgeOpen(): void {
    if (this.scheduledBadgeOpen === null) return;
    clearTimeout(this.scheduledBadgeOpen);
    this.scheduledBadgeOpen = null;
  }
}
