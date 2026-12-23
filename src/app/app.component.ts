import { NgComponentOutlet } from '@angular/common';
import { Component, inject, effect, DestroyRef, untracked, computed } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { SessionShellComponent } from './kip-ui/session/session-shell/session-shell.component';
import { SessionScopeService } from './core/session/session-scope.service';
import { AuthenticationService } from './core/session/authentication.service';
import { LocalConfigService } from './core/config/local-config.service';
import { AppLifecycleService } from './core/services/app-lifecycle.service';
import { ConnectionState, ConnectionStateMachine, IConnectionStatus } from './core/services/connection-state-machine.service';
import { ToastService } from './core/services/toast.service';
import { SoundService } from './core/services/sound.service';
import { TActivationNeed, UserActivationService } from './core/services/user-activation.service';
import { ScreenService } from './core/services/screen.service';
import { AppNetworkInitService } from './core/services/app-initNetwork.service';
import { blockBrowserSwipes } from './core/utils/browser-swipes.util';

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

/**
 * KIP's root: what lasts as long as the app, whoever is signed in. The browser's swipes kept away, the change of
 * identity, the message that asks for a touch, the connection's toasts and chimes. What the user's session shows is
 * in `SessionShellComponent`, created from the session's injector: everything in it injects the session's services.
 */
@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
  imports: [NgComponentOutlet]
})
export class AppComponent {
  protected readonly sessionInjector = inject(SessionScopeService).injector;
  protected readonly sessionShell = SessionShellComponent;
  private readonly _connectionStateMachine = inject(ConnectionStateMachine);
  private readonly authenticationService = inject(AuthenticationService);
  private readonly localConfig = inject(LocalConfigService);
  private readonly toast = inject(ToastService);
  private readonly _sound = inject(SoundService);
  private readonly _activation = inject(UserActivationService);
  private readonly _screen = inject(ScreenService);
  private readonly isTouchDevice = window.matchMedia('(hover: none) and (pointer: coarse)').matches;
  private readonly lifecycle = inject(AppLifecycleService);
  private readonly _destroyRef = inject(DestroyRef);

  private readonly bootstrapStatus = toSignal(inject(AppNetworkInitService).bootstrapStatus$, { initialValue: 'starting' });
  /** True from the chime of a lost connection until the chime of its return. */
  private _connectionLossChimed = false;
  /**
   * On a phone or a tablet, before the first touch, what the browser will block: the sounds, when they are on, and the
   * screen, when KIP keeps it on by itself. On a computer, KIP waits for a service to be refused: a display without
   * touch could never close the message.
   */
  private readonly startupNeeds = computed<TActivationNeed[]>(() => {
    if (!this.isTouchDevice || this._activation.hasBeenActive()) return [];
    return [
      ...(this._sound.soundOn() ? ['sound' as const] : []),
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
        this.lifecycle.reloadApp();
      });

    if (this.authenticationService.consumeDeviceAccessEnded()) {
      this.toast.show('This display\'s device access was removed or has expired. Request it again in Settings › Connectivity, or sign in.', 0, false, 'issue');
    }

    // One message asks the user to touch the screen, for everything that waits for it.
    effect(() => {
      const message = this.activationPrompt();
      untracked(() => message ? this.toast.pin(message, 'issue') : this.toast.unpin());
    });

    this._connectionStateMachine.status$
      .pipe(takeUntilDestroyed(this._destroyRef))
      .subscribe((status: IConnectionStatus) => this.displayConnectionsStatusNotification(status));

    effect(() => {
      const lost = this._connectionStateMachine.dataStreamLost().lost;
      untracked(() => this.chimeConnectionChange(lost));
    });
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
}
