import { Injectable, inject } from '@angular/core';
import { MatSnackBar, MatSnackBarRef } from '@angular/material/snack-bar';
import { SoundService } from '../platform/sound.service';
import { ToastSnackbarComponent, type ToastSeverity, type ToastSnackbarData } from '../../kip-ui/shared/toast-snackbar/toast-snackbar.component';

/** Volume of the toast sound, from 0 to 1. */
const TOAST_VOLUME = 0.3;

/** Puts a toast in the middle of the screen (styles.scss): Material only knows the top and the bottom. */
const CENTERED_CLASS = 'kip-toast-centered';

/** Where a toast shows: at the top, or in the middle for the state of KIP itself. */
type ToastPlace = 'top' | 'center';

/** A message that stays until KIP unpins it. */
export type PinnedToast = Required<Pick<ToastSnackbarData, 'message' | 'severity' | 'closable'>>;

@Injectable({ providedIn: 'root' })
export class ToastService {
  private readonly snackBar = inject(MatSnackBar);
  private readonly sound = inject(SoundService);
  /** The message that stays until KIP unpins it, and its toast while it is shown. */
  private pinned: PinnedToast | null = null;
  private pinnedRef: MatSnackBarRef<ToastSnackbarComponent> | null = null;
  /** The toast shown: one toast is shown at a time, and a new one replaces it. */
  private current: MatSnackBarRef<ToastSnackbarComponent> | null = null;

  /**
   * Display a Material snackbar (fire-and-forget) and return its reference.
   *
   * @param message Text to be displayed.
   * @param duration Display duration in milliseconds before automatic dismissal.
   * Duration value of 0 is indefinite or until user clicks the action button.
   * Defaults to 1500 if no value is provided.
   * @param silent A boolean that defines if the notification should make no sound (an app sound, which the user can
   * mute). Defaults true.
   * @param severity Severity styling for the snackbar. Defaults to 'message'
   * - 'message': no icon or title
   * - 'feedback': blue feedback icon and Feedback title
   * - 'issue': yellow issue icon and Issue title, for a change KIP still keeps or tries again
   * - 'problem': red problem icon and Failed title, for a change refused or lost
   * - 'confirmation': green check list icon and Confirmation title, for a user action that is done (shown by the UI
   *   that started it)
   * - 'disconnected': red signal-disconnected icon and Connection lost title, for a lost connection to Signal K
   * @param action Optional label for the snackbar action button. When omitted, no action button is displayed.
   * @returns MatSnackBarRef you can use to dismiss, subscribe to `onAction()` and handle lifecycle events.
   *
   * @example
   * this.toastService.show('Configuration saved', 1000, true, 'confirmation');
   *
   * @example
   * this.toastService.show('Plugin disabled', 0, true, 'issue', 'Enable Plugin');
   */
  public show(message: string, duration = 1500, silent = true, severity: ToastSeverity = 'message', action?: string): MatSnackBarRef<ToastSnackbarComponent> {
    return this.display({ message, action, severity }, duration, silent);
  }

  /**
   * Shows in the middle of the screen, until closed, what happened to KIP itself while the user did nothing. For the result
   * of an action, or what comes up while the user works on a dashboard, `show()`: it stays out of the way, at the top.
   *
   * @param message Text to be displayed.
   * @param severity Severity styling, as for `show()`.
   * @returns MatSnackBarRef, as for `show()`.
   * @example this.toast.announce('This device\'s access was removed.', 'issue');
   */
  public announce(message: string, severity: ToastSeverity): MatSnackBarRef<ToastSnackbarComponent> {
    return this.display({ message, severity }, 0, false, 'center');
  }

  /** Opens a toast, and plays the notification sound unless silent. */
  private display(data: ToastSnackbarData, duration: number, silent: boolean, place: ToastPlace = 'top'): MatSnackBarRef<ToastSnackbarComponent> {
    const ref = this.open(data, duration, place);
    if (!silent) this.sound.play('notification', TOAST_VOLUME);
    return ref;
  }

  /**
   * Shows a message the user only acknowledges: one OK button, no Cancel. It stays until closed.
   *
   * @param message Text to be displayed.
   * @param severity Severity styling, as for `show()`. Defaults to 'problem'.
   * @returns MatSnackBarRef, as for `show()`.
   * @example this.toast.acknowledge('Ask an administrator to enable the plugin.');
   */
  public acknowledge(message: string, severity: ToastSeverity = 'problem'): MatSnackBarRef<ToastSnackbarComponent> {
    return this.display({ message, severity, action: 'OK', acknowledgeOnly: true }, 0, false);
  }

  /**
   * Shows a message in the middle of the screen, that stays until `unpin()`. It waits for the toast shown to close, and other toasts show over it,
   * then it comes back, unless the user closed it. A second call replaces the message.
   *
   * @param message Text to be displayed.
   * @param severity Severity styling, as for `show()`.
   * @param closable False without a close button: only for a message that any touch takes away.
   *
   * @example
   * this.toastService.pin('Tap anywhere to turn on sounds.', 'issue', false);
   */
  public pin(message: string, severity: ToastSeverity = 'message', closable = true): void {
    if (this.pinnedRef && this.pinned?.message === message && this.pinned.severity === severity) return;
    this.pinned = { message, severity, closable };
    if (!this.current || this.current === this.pinnedRef) this.openPinned();
  }

  /**
   * Changes the text of the pinned message in place, without a new toast. Nothing happens once the user closed it.
   *
   * @param message Text to be displayed.
   *
   * @example
   * this.toastService.updatePinned('Retry attempt 2...');
   */
  public updatePinned(message: string): void {
    if (!this.pinned) return;
    this.pinned = { ...this.pinned, message };
    this.pinnedRef?.instance.message.set(message);
  }

  /**
   * Closes the toast shown, whatever its duration. A pinned message stays, or comes back.
   *
   * @example this.toastService.dismiss();
   */
  public dismiss(): void {
    if (this.current !== this.pinnedRef) this.current?.dismiss();
  }

  /** Removes the pinned message. */
  public unpin(): void {
    this.pinned = null;
    const ref = this.pinnedRef;
    this.pinnedRef = null;
    ref?.dismiss();
  }

  private openPinned(): void {
    if (!this.pinned) return;
    const ref = this.open({ ...this.pinned }, 0, 'center');
    this.pinnedRef = ref;
    ref.afterDismissed().subscribe(() => { if (this.pinnedRef === ref) this.pinnedRef = null; });
  }

  private open(data: ToastSnackbarData, duration: number, place: ToastPlace): MatSnackBarRef<ToastSnackbarComponent> {
    this.current = null; // the toast shown closes because it is replaced, not by the user
    const ref = this.snackBar.openFromComponent(ToastSnackbarComponent, {
      duration, verticalPosition: 'top', panelClass: place === 'center' ? CENTERED_CLASS : undefined, data
    });
    this.current = ref;
    ref.afterDismissed().subscribe(() => {
      if (this.current !== ref) return; // replaced by a newer toast
      this.current = null;
      if (ref === this.pinnedRef) this.pinned = null; // closed by the user: it does not come back
      else this.openPinned(); // the pinned message comes back
    });
    return ref;
  }
}
