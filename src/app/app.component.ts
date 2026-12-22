import { Component, OnDestroy, inject, effect, Signal, DestroyRef, viewChild, ElementRef, untracked, computed } from '@angular/core';
import { AuthenticationService } from './core/session/authentication.service';
import { LocalConfigService } from './core/config/local-config.service';
import { keptBrowserConfig } from './core/config/config-targets';
import { AppLifecycleService } from './core/services/app-lifecycle.service';
import { isAutoUpgradable } from './core/config/config-file';
import { ConfigService } from './core/config/config.service';
import { SignalKDeltaService } from './core/services/signalk-delta.service';
import { ConnectionState, ConnectionStateMachine, IConnectionStatus } from './core/services/connection-state-machine.service';
import { MatMenuModule } from '@angular/material/menu';
import { MatButtonModule } from '@angular/material/button';
import { MenuNotificationsComponent } from './kip-ui/menus/menu-notifications/menu-notifications.component';
import { NotificationOverlayService } from './core/services/notification-overlay.service';
import { OverlayModule } from '@angular/cdk/overlay';
import { RouterModule } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { GestureDirective } from './core/directives/gesture.directive';
import { MenuActionsComponent } from './kip-ui/menus/menu-actions/menu-actions.component';
import { DashboardService } from './core/services/dashboard.service';
import { SidebarsService } from './core/services/sidebars.service';
import { ShortcutsService } from './core/services/shortcuts.service';
import { DialogService } from './core/services/dialog.service';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NotificationsService } from './core/services/notifications.service';
import { DatasetStreamService } from './core/services/dataset-stream.service';
import { ConfigurationUpgradeService } from './core/config-upgrade/configuration-upgrade.service';
import { RemoteDashboardsService } from './core/services/remote-dashboards.service';
import { ToastService } from './core/services/toast.service';
import { SoundService } from './core/services/sound.service';
import { TActivationNeed, UserActivationService } from './core/services/user-activation.service';
import { ScreenService } from './core/services/screen.service';
import { AppNetworkInitService, IBootstrapIssue } from './core/services/app-initNetwork.service';
import { blockBrowserSwipes } from './core/utils/browser-swipes.util';
import { DashboardHistorySeriesSyncService } from './core/services/dashboard-history-series-sync.service';
import { firstValueFrom } from 'rxjs';
import { firstStartPrompt } from './kip-ui/session/first-start-prompt';

/**
 * The message that asks the user to touch the screen, or null when nothing waits for it.
 *
 * @param needs What waits for the user's touch.
 * @returns The message, or null.
 *
 * @example
 * activationPromptMessage(['sound', 'screen']);
 */
export function activationPromptMessage(needs: readonly TActivationNeed[]): string | null {
  const sound = needs.includes('sound');
  const screen = needs.includes('screen');
  if (sound && screen) return 'Your browser requires a tap or click to play sounds and keep the screen on. Close this message to turn them on.';
  if (screen) return 'Your browser requires a tap or click to keep the screen on. Close this message to turn it on.';
  if (sound) return 'Your browser requires a tap or click to play sounds. Close this message to turn them on.';
  return null;
}

@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.scss'],
  imports: [MenuNotificationsComponent, MenuActionsComponent, MatButtonModule, MatMenuModule, MatIconModule, RouterModule, MatSidenavModule, GestureDirective, OverlayModule, MatProgressSpinnerModule]
})
export class AppComponent implements OnDestroy {
  // ============================================================================
  // APP_INITIALIZER - Services pre-initialized in AppNetworkInitService
  // ============================================================================
  // These services are fully initialized and ready when AppComponent is created.
  // No sequencing needed; dependencies are already resolved.

  private readonly _deltaService = inject(SignalKDeltaService);
  private readonly _connectionStateMachine = inject(ConnectionStateMachine);
  private readonly _appNetworkInit = inject(AppNetworkInitService);
  private readonly _historySeriesReconcile = inject(DashboardHistorySeriesSyncService);
  public readonly authenticationService = inject(AuthenticationService);
  private readonly config = inject(ConfigService);
  private readonly localConfig = inject(LocalConfigService);
  private readonly _dataSet = inject(DatasetStreamService);

  // ============================================================================
  // AppComponent - Services initialized by this component
  // ============================================================================
  // These services are initialized on-demand when AppComponent is created.

  private readonly _dashboard = inject(DashboardService);
  private readonly _remoteControl = inject(RemoteDashboardsService);
  private readonly toast = inject(ToastService);
  private readonly _sound = inject(SoundService);
  private readonly _activation = inject(UserActivationService);
  private readonly _screen = inject(ScreenService);
  private readonly isTouchDevice = window.matchMedia('(hover: none) and (pointer: coarse)').matches;
  private readonly _notifications = inject(NotificationsService);
  protected readonly sidebars = inject(SidebarsService);
  private readonly _shortcuts = inject(ShortcutsService);
  private readonly _dialog = inject(DialogService);
  private readonly lifecycle = inject(AppLifecycleService);
  private readonly _destroyRef = inject(DestroyRef);
  private readonly _notificationOverlay = inject(NotificationOverlayService);
  protected readonly upgrade = inject(ConfigurationUpgradeService); // expose for template overlay

  private upgradeMessagesRef = viewChild<ElementRef<HTMLUListElement> | undefined>('upgradeMessages');

  private _upgradeShown = false;

  protected readonly notificationsInfo = toSignal(this._notifications.observerNotificationsInfo());
  protected readonly bootstrapStatus = toSignal(this._appNetworkInit.bootstrapStatus$, { initialValue: 'starting' });
  protected readonly bootstrapIssue: Signal<IBootstrapIssue> = toSignal(this._appNetworkInit.bootstrapIssue$, { initialValue: { reason: 'none' } as IBootstrapIssue });
  private scheduledOpen: number | null = null;
  private readonly OPEN_DELAY_MS = 300; // should match/ exceed sidenav close animation time
  private missingConfigPromptShown = false;
  /** True from the chime of a lost connection until the chime of its return. */
  private _connectionLossChimed = false;
  private readonly soundOn = computed(() => !this.config.settings.notificationConfig().sound.disableSound);
  /**
   * On a phone or a tablet, before the first touch, what the browser will block: the sounds, when they are on, and the
   * screen, when KIP keeps it on by itself. On a computer, KIP waits for a service to be refused: a display without
   * touch could never close the message.
   */
  private readonly startupNeeds = computed<TActivationNeed[]>(() => {
    if (!this.isTouchDevice || this._activation.hasBeenActive()) return [];
    return [
      ...(this.soundOn() ? ['sound' as const] : []),
      ...(this._screen.autoWakeLock() ? ['screen' as const] : [])
    ];
  });
  private readonly activationPrompt = computed(() =>
    activationPromptMessage([...this.startupNeeds(), ...this._activation.waiting()])
  );

  constructor() {
    this._destroyRef.onDestroy(blockBrowserSwipes());

    // Someone signed in or out (here, in another tab, or the session ended): the configuration in
    // use belongs to the previous identity, so KIP restarts with the right one.
    this.authenticationService.identityChanged$
      .pipe(takeUntilDestroyed(this._destroyRef))
      .subscribe(() => {
        // A user signed in: from now on this device signs in, also after the session expires.
        if (this.authenticationService.isUserSession()) this.localConfig.setSignInExpected(true);
        // Stay on the page shown now (for example Settings, after Sign out or Switch user).
        this.lifecycle.reloadApp(true);
      });

    if (this.authenticationService.consumeDeviceAccessEnded()) {
      this.toast.show('This display\'s device access was removed or has expired. Request it again in Settings › Connectivity, or sign in.', 0, false, 'issue');
    }

    // One message asks the user to touch the screen, for everything that waits for it.
    effect(() => {
      const message = this.activationPrompt();
      untracked(() => message ? this.toast.pin(message, 'issue') : this.toast.unpin());
    });

    effect(() => {
      if (this.config.status() === 'upgrade-required') {
        const liveVersion = untracked(this.config.document)?.app?.configVersion;

        if (isAutoUpgradable(liveVersion)) {
          untracked(() => void this.upgrade.runUpgrade(liveVersion));
        }

        if (!liveVersion) {
          if (!this._upgradeShown) {
            this._upgradeShown = true;
            this._dialog.openFrameDialog({
              title: 'Upgrade Instructions',
              component: 'upgrade-config',
            }, true)
              .pipe(takeUntilDestroyed(this._destroyRef))
              .subscribe();
          }
        }
      }
    });

    effect(() => {
      const msg = this.upgrade.messages();
      // Only run if the overlay is visible and there are messages
      const upgradeMessagesRef = this.upgradeMessagesRef();
      if (this.upgrade.upgrading() && msg.length && upgradeMessagesRef) {
        const ul = upgradeMessagesRef.nativeElement;
        // Scroll to the bottom
        ul.scrollTop = ul.scrollHeight;
      }
    });

    // Sequencing: only open overlay when notifications sidenav is closed.
    // Also ensure overlay is closed if the sidenav opens.
    // Use effects to react to relevant signals in an injection context.
    // Effect: open/close overlay based on dashboard static state and notificationsInfo,
    // but only when the notifications sidenav is closed.
    // We'll delay opening the overlay until after the sidenav close animation completes
    // to avoid visual overlap during the closing transition. If the sidenav re-opens
    // before the delay expires, cancel the scheduled open.
    effect(() => {
      const shouldShowBadge = this._dashboard.isDashboardPage() && !this._dashboard.isEditMode() && (this.notificationsInfo()?.alarmCount ?? 0) > 0;
      const sidenavOpen = this.sidebars.notificationsOpen();

      // If sidenav is open, immediately close overlay and cancel any scheduled open
      if (sidenavOpen) {
        if (this.scheduledOpen) {
          clearTimeout(this.scheduledOpen as unknown as number);
          this.scheduledOpen = null;
        }
        try { this._notificationOverlay.close(); } catch { /* ignore */ }
        return;
      }

      // Sidenav is closed: if we need to show the badge, schedule an open after delay
      if (shouldShowBadge) {
        if (this.scheduledOpen) {
          // already scheduled
          return;
        }
        this.scheduledOpen = window.setTimeout(() => {
          this.scheduledOpen = null;
          try { this._notificationOverlay.open(); } catch { /* ignore */ }
        }, this.OPEN_DELAY_MS);
      } else {
        // Nothing to show: ensure no scheduled open is pending and overlay closed
        if (this.scheduledOpen) {
          clearTimeout(this.scheduledOpen as unknown as number);
          this.scheduledOpen = null;
        }
        try { this._notificationOverlay.close(); } catch { /* ignore */ }
      }
    });

    this._connectionStateMachine.status$
      .pipe(takeUntilDestroyed(this._destroyRef))
      .subscribe((status: IConnectionStatus) => this.displayConnectionsStatusNotification(status));

    effect(() => {
      const lost = this._connectionStateMachine.dataStreamLost().lost;
      untracked(() => this.chimeConnectionChange(lost));
    });

    effect(() => {
      const issue = this.bootstrapIssue();
      if (issue.reason !== 'missing-shared-config' || this.missingConfigPromptShown) {
        return;
      }

      this.missingConfigPromptShown = true;
      void this.startOnServer(issue.legacyUpgradeAvailable === true);
    });

    // The first start's answer gave a configuration (kept, fresh or upgraded): KIP goes on without restarting.
    effect(() => {
      if (this.config.status() !== 'ready' || this.bootstrapIssue().reason !== 'missing-shared-config') return;
      untracked(() => this._appNetworkInit.completeFirstStart());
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
      device: this.authenticationService.isDeviceSession()
    });
    const keep = question !== null && await firstValueFrom(this._dialog.openChoiceDialog(question));
    if (keep && olderConfig) {
      void this.upgrade.runUpgrade();
    } else if (keep) {
      const kept = keptBrowserConfig();
      if (kept) void this.config.replaceDocument(kept);
    } else {
      void this.config.resetConfiguration();
    }
  }

  private displayConnectionsStatusNotification(connectionStatus: IConnectionStatus) {
    const message = connectionStatus.message;
    const silentDuringBootstrap = this.bootstrapStatus() !== 'ready';
    switch (connectionStatus.operation) {
      case 0:
        this.toast.show(message, 5000, true);
        break;
      case 1:
      case 2:
        break;
      case 3:
        this.toast.show(message, 3000, true, 'disconnected');
        break;
      case 4:
        this.toast.show(message, 3000, true, 'feedback');
        break;
      case 5:
        this.toast.show(message, 0, true, 'disconnected');
        break;
      default:
        console.error('[AppComponent] Unknown operation code:', connectionStatus.operation);
        this.toast.show(`Unknown connection status: ${connectionStatus.state}`, 0, silentDuringBootstrap, 'problem');
    }
  }

  /**
   * One chime when the live connection to Signal K drops, however many retries follow, and one when it is back. A
   * shutdown on purpose (a new server URL) stays silent, and so does its return.
   */
  private chimeConnectionChange(lost: boolean): void {
    if (lost === this._connectionLossChimed) return;
    if (lost && this._connectionStateMachine.currentState === ConnectionState.Disconnected) return;
    this._connectionLossChimed = lost;
    this._sound.chime(lost ? 'disconnected' : 'connected');
  }

  ngOnDestroy() {
    // clear any pending scheduled open to avoid orphaned timer running after destroy
    if (this.scheduledOpen) {
      clearTimeout(this.scheduledOpen as unknown as number);
      this.scheduledOpen = null;
    }
  }
}
