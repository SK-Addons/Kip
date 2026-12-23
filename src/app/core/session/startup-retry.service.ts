import { inject, Service } from '@angular/core';
import type { MatDialogRef } from '@angular/material/dialog';
import { firstValueFrom, fromEvent, map, merge, Observable, timer } from 'rxjs';
import { AppLifecycleService } from '../services/app-lifecycle.service';
import { DialogService } from '../services/dialog.service';
import { SoundService } from '../services/sound.service';
import { AuthenticationService } from './authentication.service';

/** Waits before each new try, under the startup spinner. */
const RETRY_DELAYS_MS = [3_000, 5_000, 10_000];
/** Then KIP tells the user, and checks this often behind the message. */
const QUIET_CHECK_MS = 30_000;

/** The message shown once the tries did not help. */
interface IProblemMessage {
  dialog: MatDialogRef<unknown, boolean>;
  told: string;
  /** The user asked to try again: it is closed. */
  answered: boolean;
}

/** A startup step that failed for a reason that may pass: the server or the connection. */
export class StartupProblem extends Error {
  /**
   * @param told What failed, in one sentence for the user.
   * @param cause The error behind it.
   * @example throw new StartupProblem('Cannot reach the Signal K server.', error);
   */
  constructor(readonly told: string, cause?: unknown) {
    super(told, { cause });
  }
}

/**
 * Runs a step of the startup until it succeeds (R1 and R2 in `session-scenarios.md`). A step that fails is tried
 * again after 3, 5 then 10 seconds, under the startup spinner. Then a message says what failed, with a Try again
 * button, and KIP goes on checking every 30 seconds behind it. It also tries at once when KIP comes back to the screen,
 * or the device to its network.
 *
 * One sound when the message shows, one when KIP goes on after it, as for a connection lost and found again: none for
 * the tries nor the checks, however long they last.
 *
 * @example const found = await retry.untilDone(() => readConfiguration(), step => showStep(step), identity);
 */
@Service()
export class StartupRetryService {
  private readonly auth = inject(AuthenticationService);
  private readonly dialogs = inject(DialogService);
  private readonly lifecycle = inject(AppLifecycleService);
  private readonly sound = inject(SoundService);

  /**
   * Runs a step until it succeeds.
   *
   * @param step The step. It throws a `StartupProblem` for what may pass; any other error is a bug, thrown on.
   * @param show Shows the step under way under the startup spinner.
   * @param identity Whom the step is for: nothing more is tried once someone else has taken over.
   * @returns What the step gives, or null when it was given up for another identity.
   */
  public async untilDone<T>(step: () => Promise<T>, show: (text: string) => void, identity?: string): Promise<T | null> {
    // Checked after each step too: the change may come while it runs, before anything here listens for it.
    const gone = (): boolean => identity !== undefined && this.auth.identity() !== identity;
    let message: IProblemMessage | null = null;
    let tries = 0;
    let told = false;
    try {
      while (!gone()) {
        try {
          const result = await step();
          if (gone()) return null;
          if (told) this.sound.chime('connected');
          return result;
        } catch (error) {
          if (!(error instanceof StartupProblem)) throw error;
          if (gone()) return null;
          console.warn('[Startup]', error.told, error.cause ?? '');
          if (message?.answered) {
            message = null;
            tries = 0;
          }
          if (!message && tries < RETRY_DELAYS_MS.length) {
            show(`${error.told} Trying again...`);
            await this.pause(RETRY_DELAYS_MS[tries++]);
            continue;
          }
          if (!message || message.told !== error.told) {
            message?.dialog.close();
            message = this.tell(error.told);
            if (!told) this.sound.chime('disconnected');
            told = true;
          }
          show('');
          await this.pause(QUIET_CHECK_MS, message.dialog.afterClosed());
        }
      }
      return null;
    } finally {
      message?.dialog.close();
    }
  }

  /**
   * Waits for the user's answer to a dialog, or for someone else to take over, which closes it.
   *
   * @param dialog The dialog.
   * @returns The answer; false when someone else took over.
   * @example const fresh = await retry.answer(dialogs.openStartFreshDialog(why, 'server', true));
   */
  public async answer(dialog: MatDialogRef<unknown, boolean>): Promise<boolean> {
    const answer = await firstValueFrom(merge(dialog.afterClosed(), this.auth.identityChanged$.pipe(map(() => false))));
    dialog.close();
    return answer === true;
  }

  private tell(told: string): IProblemMessage {
    const message: IProblemMessage = { dialog: this.dialogs.openStartupProblemDialog(told), told, answered: false };
    message.dialog.afterClosed().subscribe(() => message.answered = true);
    return message;
  }

  private async pause(ms: number, answer?: Observable<unknown>): Promise<void> {
    const reasons: Observable<unknown>[] = [timer(ms), this.lifecycle.resumed$, fromEvent(window, 'online'), this.auth.identityChanged$];
    if (answer) reasons.push(answer);
    await firstValueFrom(merge(...reasons));
  }
}
