import { Injectable, inject } from '@angular/core';
import type { ComponentType } from '@angular/cdk/portal';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { MatDialog, MatDialogConfig, MatDialogRef } from '@angular/material/dialog';
import { Observable, Subject, firstValueFrom, map, merge, of, take } from 'rxjs';
import { DialogComponentData, DialogDashboardPageEditorData } from '../interfaces/dialog-data';
import type { IWidgetSvcConfig } from '../interfaces/widgets-interface';
import { DialogFrameComponent } from '../../kip-ui/shared/dialog-frame/dialog-frame.component';
import { IWidgetListPayload, WidgetsListComponent } from '../../kip-ui/widget-host/widgets-list/widgets-list.component';
import { DialogDashboardPageEditorComponent } from '../../kip-ui/dashboard/dialog-dashboard-page-editor/dialog-dashboard-page-editor.component';
import type { IWidgetHistoryChartDialogData, WidgetHistoryChartDialogComponent } from '../../kip-ui/widget-host/widget-history-chart-dialog/widget-history-chart-dialog.component';
import { ISignInDialogData, SignInDialogComponent, TSignInDialogResult } from '../../kip-ui/session/sign-in-dialog/sign-in-dialog.component';
import { DeviceAccessDialogComponent, IDeviceAccessDialogData } from '../../kip-ui/session/device-access-dialog/device-access-dialog.component';
import { DialogChoiceComponent, IDialogChoiceData } from '../../kip-ui/shared/dialog-choice/dialog-choice.component';
import { firstStartPrompt, IFirstStartSituation } from '../../kip-ui/session/first-start-prompt';
import { startFreshPrompt } from '../../kip-ui/session/start-fresh-prompt';
import { readOnlyUpgradePrompt, upgradePrompt } from '../../kip-ui/session/upgrade-prompt';
import type { WidgetDefinition } from '../widget/widget-definition';
import type { WidgetOptions } from '../widget/widget-options';
import type { WidgetOptionsDialogComponent, WidgetOptionsDialogData } from '../../kip-ui/widget-options/widget-options-dialog/widget-options-dialog.component';

/** A widget chosen in the widget list. The list stays open until `closeList()`. */
export interface IWidgetChoice {
  widget: WidgetDefinition;
  closeList: () => void;
}

/** A dialog over the startup spinner: not dimmed, its centre at 40% of the screen height (about 320 px tall). */
const STARTUP_DIALOG_PLACE = { backdropClass: 'cdk-overlay-transparent-backdrop', position: { top: 'max(4dvh, calc(40dvh - 160px))' } };

@Injectable({
  providedIn: 'root'
})
export class DialogService {
  private readonly dialog = inject(MatDialog);
  private readonly bottomSheet = inject(MatBottomSheet);
  /** The dialogs opened through this instance and still open. */
  private readonly opened = new Set<MatDialogRef<unknown, unknown>>();

  /** Opens a dialog, and remembers it for `closeAll()`. */
  private open<T, D = unknown, R = unknown>(content: ComponentType<T>, config: MatDialogConfig<D>): MatDialogRef<T, R> {
    const dialog = this.dialog.open<T, D, R>(content, config);
    this.opened.add(dialog);
    dialog.afterClosed().subscribe(() => this.opened.delete(dialog));
    return dialog;
  }

  /**
   * Closes the dialogs opened through this instance, as if the user canceled them, and the bottom sheet. The session
   * has an instance of its own: its end closes its dialogs, not the sign-in's.
   *
   * @returns Settles once they are closed, their closing animation included.
   * @example await session.get(DialogService).closeAll();
   */
  public async closeAll(): Promise<void> {
    const dialogs = [...this.opened];
    const sheet = this.bottomSheet._openedBottomSheetRef;
    const closed = dialogs.map(dialog => firstValueFrom(dialog.afterClosed(), { defaultValue: undefined }));
    if (sheet) closed.push(firstValueFrom(sheet.afterDismissed(), { defaultValue: undefined }));
    dialogs.forEach(dialog => dialog.close());
    sheet?.dismiss();
    await Promise.all(closed);
  }

  /**
   * Opens the list of widgets, to add one to a dashboard. A choice leaves the list open: the caller opens the next
   * dialog over it, then closes it, so the dashboard does not show in between.
   *
   * @returns The chosen widget with the function that closes the list, or `undefined` when the user closes the list.
   * @example
   * this.dialog.openSelectWidgetDialog().subscribe(choice => {
   *   if (!choice) return;
   *   this.openOptionsOf(choice.widget);
   *   choice.closeList();
   * });
   */
  public openSelectWidgetDialog(): Observable<IWidgetChoice | undefined> {
    const chosen = new Subject<WidgetDefinition>();
    const payload: IWidgetListPayload = { choose: widget => chosen.next(widget) };
    const list = this.open<DialogFrameComponent, DialogComponentData>(DialogFrameComponent, {
      data: { title: 'Add Widget', componentType: WidgetsListComponent, payload },
      height: 'calc(100% - 30px)',
      width: 'calc(100% - 30px)',
      maxWidth: '100%',
      maxHeight: '100%'
    });
    return merge(
      chosen.pipe(map(widget => ({ widget, closeList: () => list.close() }))),
      list.afterClosed().pipe(map(() => undefined))
    ).pipe(take(1));
  }

  /**
   * Opens a dialog of a widget: its content is a component of the widget, in KIP's dialog frame (title, close button).
   *
   * @param data The title, the widget's component (`componentType`) and what the component reads (`payload`).
   * @param panelClass CSS class of the dialog's panel, for the widget's own styles.
   * @returns True if the dialog closed with a positive answer.
   * @example
   * this.dialog.openWidgetDialog({ title, componentType: DialogAisTargetComponent, payload }, 'ais-dialog-panel').subscribe();
   */
  public openWidgetDialog(data: DialogComponentData, panelClass: string): Observable<boolean> {
    return this.open<DialogFrameComponent, DialogComponentData, boolean>(DialogFrameComponent,
      {
        panelClass,
        data: data,
        height: "",
        width: "",
        maxWidth: "",
        maxHeight: "",
      }
    ).afterClosed().pipe(map(answer => answer === true));
  }

  /**
   * Opens the Signal K sign-in dialog.
   *
   * @param startup KIP is still starting: the dialog shows over the startup spinner without dimming it,
   * and cannot be closed (no close button, no Escape). Otherwise it opens over KIP like its other dialogs.
   * @param notice At startup, why the user must sign in again.
   * @returns How it closed: `signed-in`, `continue` (without an account, at startup), or undefined.
   * @example const result = await firstValueFrom(dialogs.openSignInDialog(false));
   */
  public openSignInDialog(startup: boolean, notice?: string): Observable<TSignInDialogResult> {
    return this.open<SignInDialogComponent, ISignInDialogData, TSignInDialogResult>(SignInDialogComponent, {
      data: { startup, notice },
      width: '420px',
      maxWidth: '90vw',
      disableClose: startup,
      autoFocus: 'first-tabbable',
      // At startup the dialog's centre sits at 40% of the screen height (it is about 320 px tall), and
      // the startup spinner stays visible in the lower third; once KIP runs, KIP's usual dialog backdrop.
      ...(startup ? STARTUP_DIALOG_PLACE : {})
    }).afterClosed();
  }

  /**
   * At startup, while a device access request waits for the administrator: says where to approve it,
   * and offers to cancel. Close it with `close(true)` when the answer arrives.
   *
   * @returns The dialog; it closes with true when the user cancels.
   * @example const waiting = dialogs.openDeviceAccessWaitDialog(); … waiting.close();
   */
  public openDeviceAccessWaitDialog(): MatDialogRef<DialogChoiceComponent, boolean> {
    return this.openChoice({
      title: 'Waiting for approval',
      message: ['Approve this device in the Signal K Admin UI, under Security › Access Requests. KIP continues on its own as soon as it is approved.'],
      primaryLabel: 'Cancel request'
    }, true);
  }

  /**
   * At startup, says that KIP cannot start for now, and offers to try again. Close it when KIP starts after all.
   *
   * @param told What failed, in one sentence.
   * @returns The dialog; it closes with true for Try again.
   * @example const problem = dialogs.openStartupProblemDialog('Cannot reach the Signal K server.'); … problem.close();
   */
  public openStartupProblemDialog(told: string): MatDialogRef<DialogChoiceComponent, boolean> {
    return this.openChoice({
      title: 'KIP Cannot Start',
      message: [told, 'Check the Signal K server and your connection. KIP keeps checking, and starts as soon as it can.'],
      primaryLabel: 'Try again'
    }, true);
  }

  /**
   * At startup, asks what to do about the configuration of an older KIP.
   *
   * @param place Where it is.
   * @param originalStays The older KIP's file keeps the original.
   * @returns The dialog; it closes with true to upgrade, false to start fresh.
   * @example const upgrade = await firstValueFrom(dialogs.openUpgradeDialog('server', true).afterClosed());
   */
  public openUpgradeDialog(place: 'server' | 'browser', originalStays: boolean): MatDialogRef<DialogChoiceComponent, boolean> {
    return this.openChoice(upgradePrompt(place, originalStays), true);
  }

  /**
   * At startup, asks someone with read-only access what to do about the configuration of an older KIP.
   *
   * @returns The dialog; it closes with true to use a converted copy, false to start fresh.
   * @example const convert = await firstValueFrom(dialogs.openReadOnlyUpgradeDialog().afterClosed());
   */
  public openReadOnlyUpgradeDialog(): MatDialogRef<DialogChoiceComponent, boolean> {
    return this.openChoice(readOnlyUpgradePrompt(), true);
  }

  /**
   * Asks whether to start fresh in place of a configuration KIP cannot use.
   *
   * @param why Why, in one sentence.
   * @param place Where it is, and where a copy of it stays.
   * @param startup KIP is starting: over the startup spinner. Else over KIP, like its other dialogs.
   * @returns The dialog; it closes with true to start fresh, false to change nothing.
   * @example const fresh = await firstValueFrom(dialogs.openStartFreshDialog(why, 'server').afterClosed());
   */
  public openStartFreshDialog(why: string, place: 'server' | 'browser', startup = false): MatDialogRef<DialogChoiceComponent, boolean> {
    return this.openChoice(startFreshPrompt(why, place), startup);
  }

  /**
   * At startup, tells about a configuration KIP cannot use, where there is nothing to choose.
   *
   * @param message What to tell.
   * @param action The only button.
   * @returns The dialog.
   * @example dialogs.openUnsupportedConfigurationDialog([why, 'KIP cannot start with it.'], 'Try again');
   */
  public openUnsupportedConfigurationDialog(message: string[], action: string): MatDialogRef<DialogChoiceComponent, boolean> {
    return this.openChoice({ title: 'Unsupported Configuration', message, primaryLabel: action }, true);
  }

  /** A question that needs its answer: no close button, no Escape. At startup, over the startup spinner. */
  private openChoice(data: IDialogChoiceData, startup: boolean): MatDialogRef<DialogChoiceComponent, boolean> {
    return this.open<DialogChoiceComponent, IDialogChoiceData, boolean>(DialogChoiceComponent, {
      data,
      width: '520px',
      maxWidth: '90vw',
      disableClose: true,
      ...(startup ? STARTUP_DIALOG_PLACE : {})
    });
  }

  /**
   * Opens the explanation shown before a device access request.
   *
   * @param startup KIP is still starting: the dialog leaves out the link to the help, which is not there yet.
   * @returns True when the user chooses Send request.
   * @example if (await firstValueFrom(dialogs.openDeviceAccessDialog(false))) await auth.requestDeviceAccess(kipUUID);
   */
  public openDeviceAccessDialog(startup: boolean): Observable<boolean> {
    return this.open<DeviceAccessDialogComponent, IDeviceAccessDialogData, boolean>(DeviceAccessDialogComponent, {
      data: { startup },
      // A reading width on large screens, nearly the whole screen on a phone.
      width: '640px',
      maxWidth: '90vw',
      maxHeight: '95dvh'
    }).afterClosed().pipe(map(sent => sent === true));
  }

  /**
   * At startup, asks a user or device that has no configuration on the server yet what to start from, over the
   * startup spinner: keep this browser's dashboards, or start fresh. Nothing to choose: no question.
   *
   * @param situation What KIP found.
   * @returns True to keep, false to start fresh (also when there was nothing to ask).
   * @example const keep = await firstValueFrom(dialogs.openFirstStartDialog({ browserConfig, device }));
   */
  public openFirstStartDialog(situation: IFirstStartSituation): Observable<boolean> {
    const question = firstStartPrompt(situation);
    if (!question) return of(false);
    return this.openChoice(question, true).afterClosed().pipe(map(answer => answer === true));
  }

  /**
   * Asks a question with two answers that both lead somewhere usable: no close button, no Escape.
   *
   * @param data Title, paragraphs and the two answers.
   * @returns True for the primary answer, false for the other.
   * @example if (await firstValueFrom(dialogs.openChoiceDialog(question))) { … }
   */
  public openChoiceDialog(data: IDialogChoiceData): Observable<boolean> {
    return this.openChoice(data, false).afterClosed().pipe(map(answer => answer === true));
  }

  public openDashboardPageEditorDialog(data: DialogDashboardPageEditorData): MatDialogRef<DialogDashboardPageEditorComponent> {
    return this.open(DialogDashboardPageEditorComponent,
      {
        data: data,
        minWidth: "60vw",
        maxWidth: "90vw",
        maxHeight: "95dvh",
        disableClose: false,
      }
    );
  }

  /**
   * Opens the options dialog of a widget. Its code is loaded on first use: only editing needs it.
   *
   * @param config The config to edit.
   * @param title Title of the dialog, 'Widget Options' by default.
   * @param options What the widget declares that the user can set. Without them, the dialog of the widgets that do not
   * declare their options yet opens.
   * @returns The dialog; it closes with the new config when the user saves.
   * @example
   * const dialog = await this.dialog.openWidgetOptions(config, undefined, definition.options);
   */
  public async openWidgetOptions(config: IWidgetSvcConfig, title?: string, options?: WidgetOptions): Promise<MatDialogRef<unknown, IWidgetSvcConfig>> {
    const size = { minWidth: '50vw', maxWidth: '90vw', closeOnNavigation: true };
    if (options) {
      const { WidgetOptionsDialogComponent } = await import('../../kip-ui/widget-options/widget-options-dialog/widget-options-dialog.component');
      return this.open<WidgetOptionsDialogComponent, WidgetOptionsDialogData, IWidgetSvcConfig>(WidgetOptionsDialogComponent, {
        ...size, data: { config, options, title: title ?? 'Widget Options' }
      });
    }
    const { RootModalWidgetConfigComponent } = await import('../../widget-config/root-modal-widget-config/root-modal-widget-config.component');
    const dialogRef = this.open<InstanceType<typeof RootModalWidgetConfigComponent>, IWidgetSvcConfig, IWidgetSvcConfig>(RootModalWidgetConfigComponent, { ...size, data: config });
    if (title) dialogRef.componentInstance.titleDialog.set(title);
    return dialogRef;
  }

  /**
   * Opens a history-only chart dialog for a widget.
   *
   * @param {IWidgetHistoryChartDialogData} data Widget history dialog payload.
   * @returns {Promise<MatDialogRef<WidgetHistoryChartDialogComponent>>} Dialog reference.
   *
   * @remarks The history chart dialog (and its chart.js dependency) is lazy-loaded so it stays out
   * of the initial bundle and is only fetched the first time a user opens widget history.
   *
   * @example
   * const ref = await dialogService.openWidgetHistoryDialog({ title: 'History', widget, seriesDefinitions });
   */
  public async openWidgetHistoryDialog(data: IWidgetHistoryChartDialogData): Promise<MatDialogRef<WidgetHistoryChartDialogComponent>> {
    const { WidgetHistoryChartDialogComponent } = await import('../../kip-ui/widget-host/widget-history-chart-dialog/widget-history-chart-dialog.component');
    return this.open(WidgetHistoryChartDialogComponent,
      {
        data,
        minWidth: '70vw',
        maxWidth: '95vw',
        maxHeight: '95vh',
        disableClose: false,
      }
    );
  }
}
