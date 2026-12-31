import { Injectable, inject } from '@angular/core';
import type { ComponentType } from '@angular/cdk/portal';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { MatDialog, MatDialogConfig, MatDialogRef, MatDialogState } from '@angular/material/dialog';
import { Observable, firstValueFrom, map, of } from 'rxjs';
import { DialogDashboardPageEditorData } from '../interfaces/dialog-data';
import type { WidgetConfig } from '../widget/widget-config';
import { DialogShellComponent, type DialogShellData } from '../../kip-ui/shared/dialog-shell/dialog-shell.component';
import { WidgetsListComponent } from '../../kip-ui/widget-dialogs/widgets-list/widgets-list.component';
import { DialogDashboardPageEditorComponent } from '../../kip-ui/dashboard/dialog-dashboard-page-editor/dialog-dashboard-page-editor.component';
import type { IWidgetHistoryChartDialogData, WidgetHistoryChartDialogComponent } from '../../kip-ui/widget-dialogs/widget-history-chart-dialog/widget-history-chart-dialog.component';
import { ISignInDialogData, SignInDialogComponent, TSignInDialogResult } from '../../kip-ui/session/sign-in-dialog/sign-in-dialog.component';
import { DeviceAccessDialogComponent, IDeviceAccessDialogData } from '../../kip-ui/session/device-access-dialog/device-access-dialog.component';
import { IRenameDeviceDialogData, RenameDeviceDialogComponent } from '../../kip-ui/session/rename-device-dialog/rename-device-dialog.component';
import { DialogChoiceComponent, IDialogChoiceData } from '../../kip-ui/shared/dialog-choice/dialog-choice.component';
import { firstStartPrompt, IFirstStartSituation } from '../../kip-ui/session/first-start-prompt';
import { startFreshPrompt } from '../../kip-ui/session/start-fresh-prompt';
import { readOnlyUpgradePrompt, templatesUpgradePrompt, upgradePrompt } from '../../kip-ui/session/upgrade-prompt';
import type { WidgetConfigFile, WidgetDefinition } from '../widget/widget-definition';

/** Loads the code of the widgets' options form, in a chunk of its own. */
export const importOptionsForm = () => import('../../kip-ui/widget-options/widget-options-form/widget-options-form.component');

/** A widget chosen in the Add Widget dialog, and what the dialog can do next. */
export interface IWidgetChoice {
  widget: WidgetDefinition;
  /** Shows a progress bar in the dialog while some work runs, such as loading the widget's code. */
  whileLoading<T>(work: Promise<T>): Promise<T>;
  /**
   * Shows the options of the new widget in the same dialog, with the way back to the list. A widget with nothing to set
   * skips them.
   *
   * @returns The config to add the widget with, the dialog then closed; undefined when the user goes back to the list or
   * closes the dialog. Fails when the options cannot be loaded.
   */
  options(config: WidgetConfig, title: string): Promise<WidgetConfig | undefined>;
  /** Closes the dialog. */
  close(): void;
}

/** The panel class of the dialog shell's dialogs: their colours (`styles/interface/_overlays.scss`). */
const SHELL_PANEL = 'kip-dialog-shell';
/**
 * Add Widget and the options of a widget: one size for every step, so the dialog does not jump; full screen on a phone
 * (`styles/interface/_overlays.scss`), where the body's content pads itself.
 */
const FLOW_DIALOG: MatDialogConfig = {
  panelClass: [SHELL_PANEL, 'kip-dialog-flow'],
  width: '760px',
  height: '760px',
  maxWidth: 'calc(100vw - 32px)',
  maxHeight: 'calc(100dvh - 32px)'
};

/** A dialog to read before choosing (device access, renaming): a reading width, nearly the whole screen on a phone. */
const READING_DIALOG: MatDialogConfig = {
  width: '640px',
  maxWidth: '90vw',
  maxHeight: '95dvh'
};

/** Whether a dialog is open, and not closing. */
function isOpen(dialog: MatDialogRef<unknown, unknown>): boolean {
  return dialog.getState() === MatDialogState.OPEN;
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
   * Opens the Add Widget dialog: the list of widgets, then the options of the one chosen in the same panel. The list
   * stays open while a choice is handled, and the user can choose again once it is.
   *
   * @param handle Handles a choice: checks it, then asks for its options (`choice.options()`) and adds the widget.
   * @example
   * this.dialog.openAddWidgetDialog(async choice => {
   *   const config = await choice.options(choice.widget.config.DEFAULT_CONFIG, `New ${choice.widget.name}`);
   *   if (config) this.add(choice.widget, config);
   * });
   */
  public openAddWidgetDialog(handle: (choice: IWidgetChoice) => Promise<void>): void {
    const list: DialogShellData = {
      title: 'Add Widget', content: WidgetsListComponent, inputs: { choose: (widget: WidgetDefinition) => handle(choiceOf(widget)) },
      fullScreenOnPhone: true
    };
    const dialog = this.open<DialogShellComponent, DialogShellData, WidgetConfig | false>(DialogShellComponent, { ...FLOW_DIALOG, data: list });
    // Kept: the dialog forgets it once closed, and a choice can still be handled then.
    const shell = dialog.componentInstance;
    const choiceOf = (widget: WidgetDefinition): IWidgetChoice => ({
      widget,
      whileLoading: work => (isOpen(dialog) ? shell.whileLoading(work) : work),
      options: (config, title) => this.optionsOfNewWidget(dialog, shell, list, widget.config, config, title),
      close: () => dialog.close()
    });
  }

  private async optionsOfNewWidget(
    dialog: MatDialogRef<DialogShellComponent, WidgetConfig | false>, shell: DialogShellComponent, list: DialogShellData,
    widget: WidgetConfigFile, config: WidgetConfig, title: string
  ): Promise<WidgetConfig | undefined> {
    if (!isOpen(dialog)) return undefined;
    const form = await shell.whileLoading(this.loadOptionsForm(widget));
    // The user can close the dialog while the form loads: then nothing is added.
    if (!isOpen(dialog)) return undefined;
    if (!form.hasOptions) {
      dialog.close();
      return config;
    }
    return new Promise(resolve => {
      const closed = dialog.afterClosed().subscribe(saved => resolve(saved || undefined));
      const back = (): void => {
        closed.unsubscribe();
        shell.show(list);
        resolve(undefined);
      };
      shell.show({ ...form.step(config, title, true), action: 'Add', back });
    });
  }

  /** The options form of a widget, its code and the widget's own controls loaded: whether it has anything to show, and its step in the dialog shell. */
  private async loadOptionsForm(widget: WidgetConfigFile): Promise<{ hasOptions: boolean; step: (config: WidgetConfig, title: string, adding?: boolean) => DialogShellData }> {
    const form = await importOptionsForm();
    await form.loadOwnControls(widget.OPTIONS ?? []);
    return {
      hasOptions: form.hasOptions(widget),
      step: (config: WidgetConfig, title: string, adding = false): DialogShellData => ({
        title,
        content: form.WidgetOptionsFormComponent,
        providers: [{ provide: form.WIDGET_OPTIONS_FORM_DATA, useValue: { config, widget, adding } }],
        action: 'Save'
      })
    };
  }

  /**
   * Opens a dialog of a widget: its body is a component of the widget, in KIP's dialog shell (title, close button).
   *
   * @param data The title, the widget's component (`content`) and its inputs.
   * @param panelClass CSS class of the dialog's panel, for the widget's own styles.
   * @returns True if the dialog closed with a positive answer.
   * @example
   * this.dialog.openWidgetDialog({ title, content: DialogAisTargetComponent, inputs: { track } }, 'ais-dialog-panel').subscribe();
   */
  public openWidgetDialog(data: DialogShellData, panelClass: string): Observable<boolean> {
    return this.open<DialogShellComponent, DialogShellData, boolean>(DialogShellComponent,
      {
        panelClass: [SHELL_PANEL, panelClass],
        data: data,
        height: "",
        width: "",
        maxWidth: "",
        maxHeight: "",
      }
    ).afterClosed().pipe(map(answer => answer === true));
  }

  /**
   * Opens a dialog of KIP's pages in the dialog shell (title, close button, Cancel and its action), such as New profile.
   *
   * @param data The title, the body's component and its inputs, and the action.
   * @returns What the body closed the dialog with; false when canceled.
   * @example const made = await firstValueFrom(dialogs.openShellDialog<INameResult>({ title: 'New profile', content, action: 'Create' }));
   */
  public openShellDialog<R>(data: DialogShellData): Observable<R | false> {
    return this.open<DialogShellComponent, DialogShellData, R | false>(DialogShellComponent, {
      panelClass: SHELL_PANEL,
      data,
      width: '420px',
      maxWidth: '90vw'
    }).afterClosed().pipe(map(answer => answer ?? false));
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
   * @param originalStays The original stays where the older KIP left it.
   * @returns The dialog; it closes with true to upgrade, false to start fresh.
   * @example const upgrade = await firstValueFrom(dialogs.openUpgradeDialog('server', true).afterClosed());
   */
  public openUpgradeDialog(place: 'server' | 'browser', originalStays: boolean): MatDialogRef<DialogChoiceComponent, boolean> {
    return this.openChoice(upgradePrompt(place, originalStays), true);
  }

  /**
   * At startup, asks an admin what to do about Global's configurations of an older KIP (CF-U1).
   *
   * @returns The dialog; it closes with true to make them templates, false to make none.
   * @example const templates = await firstValueFrom(dialogs.openTemplatesUpgradeDialog().afterClosed());
   */
  public openTemplatesUpgradeDialog(): MatDialogRef<DialogChoiceComponent, boolean> {
    return this.openChoice(templatesUpgradePrompt(), true);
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
   * @param startup KIP is starting: over the startup spinner. Else over KIP, like its other dialogs.
   * @returns The dialog; it closes with true to start fresh, false to change nothing.
   * @example const fresh = await firstValueFrom(dialogs.openStartFreshDialog(why).afterClosed());
   */
  public openStartFreshDialog(why: string, startup = false): MatDialogRef<DialogChoiceComponent, boolean> {
    return this.openChoice(startFreshPrompt(why), startup);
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
   * Opens the explanation shown before a device access request, which asks for the name of this device (U-A4).
   *
   * @param startup KIP is still starting: the dialog leaves out the link to the help, which is not there yet.
   * @returns The name of this device when the user chooses Send request; null otherwise.
   * @example
   * const name = await firstValueFrom(dialogs.openDeviceAccessDialog(false));
   * if (name) await deviceAccess.request(name);
   */
  public openDeviceAccessDialog(startup: boolean): Observable<string | null> {
    return this.open<DeviceAccessDialogComponent, IDeviceAccessDialogData, string | null>(DeviceAccessDialogComponent, {
      ...READING_DIALOG,
      data: { startup }
    }).afterClosed().pipe(map(name => name ?? null));
  }

  /**
   * Asks before a device with device access takes a new name, which needs a new device access request (U-A6).
   *
   * @param newName The name the device would take.
   * @returns True when the user chooses Send request.
   * @example if (await firstValueFrom(dialogs.openRenameDeviceDialog('Helm'))) { … }
   */
  public openRenameDeviceDialog(newName: string): Observable<boolean> {
    return this.open<RenameDeviceDialogComponent, IRenameDeviceDialogData, boolean>(RenameDeviceDialogComponent, {
      ...READING_DIALOG,
      data: { newName }
    }).afterClosed().pipe(map(send => send === true));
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
   * Opens the options dialog of a widget: its options form in the dialog shell, with Save. Its code is loaded on first
   * use: only editing needs it.
   *
   * @param config The config to edit.
   * @param title Title of the dialog: 'Options' after a subject, 'Widget Options' without one, by default.
   * @param subject What it is about, before the title and a middle dot: the widget's title, cut first when the bar is short.
   * @param widget The widget's `.config.ts`: its `DEFAULT_CONFIG` gives the standard options, its `OPTIONS` the others, its
   * `PATHS` describe its paths.
   * @returns The dialog; it closes with the new config when the user saves. Undefined for a widget with nothing to set:
   * no dialog opens.
   * @example
   * const dialog = await this.dialog.openWidgetOptions(config, undefined, definition.config);
   */
  public async openWidgetOptions(config: WidgetConfig, title?: string, widget: WidgetConfigFile = { DEFAULT_CONFIG: {} }, subject?: string): Promise<MatDialogRef<unknown, WidgetConfig> | undefined> {
    const form = await this.loadOptionsForm(widget);
    if (!form.hasOptions) return undefined;
    return this.open<DialogShellComponent, DialogShellData, WidgetConfig>(DialogShellComponent, {
      ...FLOW_DIALOG, closeOnNavigation: true,
      data: { ...form.step(config, title ?? (subject ? 'Options' : 'Widget Options')), subject, fullScreenOnPhone: true }
    });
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
    const { WidgetHistoryChartDialogComponent } = await import('../../kip-ui/widget-dialogs/widget-history-chart-dialog/widget-history-chart-dialog.component');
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
