import { Injectable, inject } from '@angular/core';
import { MatSnackBar, MatSnackBarRef } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
import { SoundService } from '../platform/sound.service';
import { ToastSnackbarComponent, type ToastSeverity, type ToastSnackbarData } from '../../kip-ui/shared/toast-snackbar/toast-snackbar.component';

/** Volume of the toast sound, from 0 to 1. */
const TOAST_VOLUME = 0.3;

/** How long a toast stays, in milliseconds. */
const BRIEF = 3000;
const TIME_TO_UNDO = 5000;
const TIME_TO_READ = 8000;
const UNTIL_CLOSED = 0;

/** How many errors wait for the user to close them: the latest ones. */
const MAX_UNREAD_ERRORS = 3;

/** Puts a toast lower than Material's top (styles/interface/_overlays.scss), for the state of KIP itself. */
const STATE_CLASS = 'kip-toast-state';

/** A message that stays until KIP unpins it. */
export type PinnedToast = Required<Pick<ToastSnackbarData, 'message' | 'severity' | 'closable'>>;

type ToastRef = MatSnackBarRef<ToastSnackbarComponent>;

/**
 * Every short message of KIP. The method says what kind of message it is, and the kind decides how long it stays,
 * whether it plays a sound (which the user can mute) and where it shows:
 *
 * - `error()`: refused or lost. Until closed, with a sound; those the user has not closed come back, the three latest at most,
 *   after the toasts that covered them.
 * - `warning()`: nothing is lost, KIP keeps the change or tries again, or something needs the user. Until closed, with a sound.
 * - `completed()`: an action of the user is done, told by the UI that started it. Brief, silent. The error it covers is settled.
 * - `copied()`: the same look, for a copy to the clipboard, which settles no error.
 * - `info()`: everything else. Brief, silent.
 * - `undo()`, `offer()` and `ask()`: the toasts with a button.
 * - `announce()` and `pin()`: the state of KIP itself, while the user did nothing. Lower on the screen than the others.
 *
 * One toast is shown at a time, and a new one replaces it.
 *
 * The text says what happened, then what to do, for someone aboard who does not know the software: no product name
 * (KIP, Signal K), "the server" only when the user has something to do there, no technical detail.
 */
@Injectable({ providedIn: 'root' })
export class ToastService {
  private readonly snackBar = inject(MatSnackBar);
  private readonly sound = inject(SoundService);
  /** The message that stays until KIP unpins it, and its toast while it is shown. */
  private pinned: PinnedToast | null = null;
  private pinnedRef: ToastRef | null = null;
  /** The errors the user has not closed, the latest last: the one shown, and those covered by another toast. At most `MAX_UNREAD_ERRORS`. */
  private unreadErrors: string[] = [];
  /** The toast shown, and its error if it is one. */
  private current: ToastRef | null = null;
  private currentError: string | null = null;

  /**
   * Something was refused or lost. The same error is not shown twice while it is on the screen.
   *
   * @param message Text to be displayed, in plain words: technical details go to the console.
   * @example this.toast.error('The options could not be loaded. Try again.');
   */
  public error(message: string): void {
    if (this.currentError === message) return;
    this.unreadErrors = [...this.unreadErrors.filter(unread => unread !== message), message].slice(-MAX_UNREAD_ERRORS);
    this.openError(message);
    this.playSound();
  }

  /**
   * Nothing is lost, but the user should know, or has something to do.
   *
   * @param message Text to be displayed.
   * @returns The toast, to close it once it is no longer true.
   * @example const notice = this.toast.warning('Changes not saved yet: the server cannot be reached. Trying again…');
   */
  public warning(message: string): ToastRef {
    const ref = this.open({ message, severity: 'warning' }, UNTIL_CLOSED);
    this.playSound();
    return ref;
  }

  /**
   * An action of the user is done. The error on the screen does not come back: the user tried again, and it worked.
   *
   * @param message Text to be displayed.
   * @example this.toast.completed('Connection settings reset.');
   */
  public completed(message: string): void {
    this.unreadErrors = this.unreadErrors.filter(unread => unread !== this.currentError);
    this.copied(message);
  }

  /**
   * Something is on the clipboard. Unlike after `completed()`, the error it covers comes back: a copy settles nothing.
   *
   * @param message Text to be displayed.
   * @example this.toast.copied('Path copied.');
   */
  public copied(message: string): void {
    this.open({ message, severity: 'completed' }, BRIEF);
  }

  /**
   * Something to know that is neither a problem nor the result of an action.
   *
   * @param message Text to be displayed.
   * @example this.toast.info('This widget has no options.');
   */
  public info(message: string): void {
    this.open({ message, severity: 'info' }, BRIEF);
  }

  /**
   * An action is done, and the user can take it back for a moment.
   *
   * @param message Text to be displayed.
   * @returns The toast: `onAction()` tells that the user chose Undo; close it when Undo is no longer possible.
   * @example this.toast.undo('“Pump” deleted.').onAction().subscribe(() => this.restore(pump));
   */
  public undo(message: string): ToastRef {
    return this.open({ message, severity: 'info', action: 'Undo' }, TIME_TO_UNDO);
  }

  /**
   * Something to know, with a button to go further, such as to a page of the help.
   *
   * @param message Text to be displayed.
   * @param action Label of the button.
   * @returns The toast: `onAction()` tells that the user pressed the button.
   * @example this.toast.offer('The shortcut keys have changed.', 'See the keys').onAction().subscribe(() => this.openHelp());
   */
  public offer(message: string, action: string): ToastRef {
    return this.open({ message, severity: 'info', action }, TIME_TO_READ);
  }

  /**
   * Asks the user something, with Cancel beside the action. It stays until answered; another toast that replaces it
   * cancels it.
   *
   * @param message The question.
   * @param action Label of the button that accepts.
   * @returns True once accepted, false otherwise.
   * @example if (await this.toast.ask('This needs the Derived Data plugin. Turn it on?', 'OK')) this.enable();
   */
  public async ask(message: string, action: string): Promise<boolean> {
    const ref = this.open({ message, severity: 'question', action, cancellable: true }, UNTIL_CLOSED);
    this.playSound();
    return (await firstValueFrom(ref.afterDismissed())).dismissedByAction;
  }

  /**
   * Tells, until closed, what happened to KIP itself while the user did nothing.
   *
   * @param message Text to be displayed.
   * @example this.toast.announce('This device no longer has access.');
   */
  public announce(message: string): void {
    this.open({ message, severity: 'warning' }, UNTIL_CLOSED, STATE_CLASS);
    this.playSound();
  }

  /**
   * Shows the state of KIP itself, silently, until `unpin()`. It waits for the toast shown and the unread errors to
   * close, and other toasts show over it, then it comes back, unless the user closed it. A second call replaces the message.
   *
   * @param message Text to be displayed.
   * @param severity How it looks: its icon, title and colour.
   * @param closable False without a close button: only for a message that any touch takes away.
   *
   * @example
   * this.toast.pin('Tap anywhere to turn on sounds.', 'info', false);
   */
  public pin(message: string, severity: ToastSeverity, closable = true): void {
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
   * this.toast.updatePinned('Tap anywhere to turn on sounds and keep the screen on.');
   */
  public updatePinned(message: string): void {
    if (!this.pinned) return;
    this.pinned = { ...this.pinned, message };
    this.pinnedRef?.instance.message.set(message);
  }

  /**
   * Closes the toast shown and forgets the unread errors. A pinned message stays, or comes back.
   *
   * @example this.toast.dismiss();
   */
  public dismiss(): void {
    this.unreadErrors = [];
    this.currentError = null;
    if (this.current !== this.pinnedRef) this.current?.dismiss();
  }

  /** Removes the pinned message. */
  public unpin(): void {
    this.pinned = null;
    const ref = this.pinnedRef;
    this.pinnedRef = null;
    ref?.dismiss();
  }

  private playSound(): void {
    this.sound.play('notification', TOAST_VOLUME);
  }

  private openError(message: string): void {
    const ref = this.open({ message, severity: 'error' }, UNTIL_CLOSED);
    this.currentError = message;
    ref.instance.closing.subscribe(() => {
      this.unreadErrors = this.unreadErrors.filter(unread => unread !== message);
      if (this.current === ref) this.currentError = null;
    });
  }

  private openPinned(): void {
    if (!this.pinned) return;
    const ref = this.open({ ...this.pinned }, UNTIL_CLOSED, STATE_CLASS);
    this.pinnedRef = ref;
    ref.instance.closing.subscribe(() => { if (this.pinnedRef === ref) this.pinned = null; }); // it does not come back
    ref.afterDismissed().subscribe(() => { if (this.pinnedRef === ref) this.pinnedRef = null; });
  }

  private open(data: ToastSnackbarData, duration: number, panelClass?: string): ToastRef {
    this.current = null; // the toast shown closes because it is replaced, not by the user
    this.currentError = null;
    const ref = this.snackBar.openFromComponent(ToastSnackbarComponent, { duration, verticalPosition: 'top', panelClass, data });
    this.current = ref;
    ref.afterDismissed().subscribe(() => {
      if (this.current === ref) this.closed(); // otherwise replaced by a newer toast
    });
    return ref;
  }

  /** The toast shown closed, by the user or in time: what it covered comes back, an unread error first. */
  private closed(): void {
    this.current = null;
    this.currentError = null;
    const unread = this.unreadErrors.at(-1);
    if (unread !== undefined) this.openError(unread);
    else this.openPinned();
  }
}
