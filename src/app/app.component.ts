import { NgComponentOutlet } from '@angular/common';
import { Component, inject, effect, DestroyRef, untracked, computed } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { StartupScreenComponent } from './kip-ui/session/startup-screen/startup-screen.component';
import { SessionShellComponent } from './kip-ui/session/session-shell/session-shell.component';
import { SessionScopeService } from './core/session/session-scope.service';
import { ConnectionState, ConnectionStateMachine } from './core/signalk/connection-state-machine.service';
import { ToastService } from './core/ui/toast.service';
import type { ToastSeverity } from './kip-ui/shared/toast-snackbar/toast-snackbar.component';
import { SoundService } from './core/platform/sound.service';
import { TActivationNeed, UserActivationService } from './core/platform/user-activation.service';
import { ScreenService } from './core/platform/screen.service';
import { blockBrowserSwipes } from './core/input/browser-swipes.util';

/**
 * The message that asks the user to touch the screen, or null when nothing waits for it.
 *
 * @param needs What waits for the user's touch.
 * @param touch Whether the user touches the screen (tap), or has a mouse (click).
 * @returns The message, or null.
 *
 * @example
 * activationPromptMessage(['sound', 'screen'], true); // 'Tap anywhere to turn on sounds and keep the screen on.'
 */
export function activationPromptMessage(needs: readonly TActivationNeed[], touch: boolean): string | null {
  const effects = [
    ...(needs.includes('sound') ? ['turn on sounds'] : []),
    ...(needs.includes('screen') ? ['keep the screen on'] : [])
  ];
  return effects.length ? `${touch ? 'Tap' : 'Click'} anywhere to ${effects.join(' and ')}.` : null;
}

const CONNECTION_FAILED: ReadonlySet<ConnectionState> = new Set([ConnectionState.HTTPError, ConnectionState.WebSocketRetrying]);
const CONNECTION_GOOD: ReadonlySet<ConnectionState> = new Set([ConnectionState.HTTPConnected, ConnectionState.Connected]);

/** A message that stays while what it tells lasts. */
interface PinnedMessage {
  message: string;
  severity: ToastSeverity;
  /** The user can close it. */
  closable: boolean;
}

/**
 * KIP's root: what lasts as long as the app, whoever is signed in. The browser's swipes kept away, the
 * message that asks for a touch, the connection's toast and chimes, and the startup screen between two sessions. What the user's session shows is
 * in `SessionShellComponent`, created from the session's injector: everything in it injects the session's services.
 */
@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
  imports: [NgComponentOutlet, StartupScreenComponent]
})
export class AppComponent {
  /** The session to show; the startup screen shows while there is none. */
  protected readonly sessionInjector = inject(SessionScopeService).shown;
  protected readonly sessionShell = SessionShellComponent;
  private readonly _connectionStateMachine = inject(ConnectionStateMachine);
  private readonly toast = inject(ToastService);
  private readonly _sound = inject(SoundService);
  private readonly _activation = inject(UserActivationService);
  private readonly _screen = inject(ScreenService);
  private readonly isTouchDevice = window.matchMedia('(hover: none) and (pointer: coarse)').matches;
  private readonly _destroyRef = inject(DestroyRef);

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
    activationPromptMessage([...this.startupNeeds(), ...this._activation.waiting()], this.isTouchDevice)
  );
  /** Why the connection fails, with the count of retries, until it is back; null while it is good. */
  private readonly connectionProblem = toSignal(this._connectionStateMachine.status$.pipe(
    filter(({ state }) => CONNECTION_FAILED.has(state) || CONNECTION_GOOD.has(state)), // the other states are steps
    map(({ state, message }) => CONNECTION_FAILED.has(state) ? message : null)
  ), { initialValue: null });
  /** The message that stays now: a failed connection comes before the touch. */
  private readonly pinnedMessage = computed<PinnedMessage | null>(() => {
    // Without a session, the startup screen tells what happens.
    const problem = this.sessionInjector() ? this.connectionProblem() : null;
    if (problem) return { message: problem, severity: 'disconnected', closable: true };
    const prompt = this.activationPrompt();
    // Without a close button: any touch takes it away.
    return prompt ? { message: prompt, severity: 'issue', closable: false } : null;
  });
  /** The severity of the message pinned last, which tells the two messages apart. */
  private pinnedSeverity: ToastSeverity | null = null;

  constructor() {
    this._destroyRef.onDestroy(blockBrowserSwipes());

    // One toast for a lost connection, its text following the retries, and one for everything that waits for a touch.
    effect(() => {
      const pinned = this.pinnedMessage();
      untracked(() => this.showPinned(pinned));
    });

    effect(() => {
      const lost = this._connectionStateMachine.dataStreamLost().lost;
      untracked(() => this.chimeConnectionChange(lost));
    });
  }

  /** Shows a message that stays, changes its text in place, or takes it away. */
  private showPinned(pinned: PinnedMessage | null): void {
    if (!pinned) this.toast.unpin();
    else if (pinned.severity === this.pinnedSeverity) this.toast.updatePinned(pinned.message);
    else this.toast.pin(pinned.message, pinned.severity, pinned.closable);
    this.pinnedSeverity = pinned?.severity ?? null;
  }

  /**
   * One chime when the live connection to Signal K drops, however many retries follow, and one when it is back.
   */
  private chimeConnectionChange(lost: boolean): void {
    if (lost === this._connectionLossChimed) return;
    if (lost && !this.sessionInjector()) return; // KIP starts or changes session: StartupRetryService tells
    this._connectionLossChimed = lost;
    this._sound.chime(lost ? 'disconnected' : 'connected');
  }
}
