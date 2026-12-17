import { Injectable, inject } from '@angular/core';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { Observable } from 'rxjs';
import { DialogComponentData, DialogConfirmationData, DialogNameData, DialogDashboardPageEditorData } from '../interfaces/dialog-data';
import type { IWidgetSvcConfig } from '../interfaces/widgets-interface';
import { DialogFrameComponent } from '../../kip-ui/shared/dialog-frame/dialog-frame.component';
import { DialogConfirmationComponent } from '../../kip-ui/shared/dialog-confirmation/dialog-confirmation.component';
import { DialogNameComponent } from '../../kip-ui/shared/dialog-name/dialog-name.component';
import { RootModalWidgetConfigComponent } from '../../widget-config/root-modal-widget-config/root-modal-widget-config.component';
import { WidgetsListComponent } from '../../kip-ui/widget-host/widgets-list/widgets-list.component';
import { UpgradeConfigComponent } from '../config-upgrade/upgrade-config/upgrade-config.component';
import { DialogDashboardPageEditorComponent } from '../../kip-ui/dashboard/dialog-dashboard-page-editor/dialog-dashboard-page-editor.component';
import { DialogAisTargetComponent } from '../../widgets/ais-radar/dialog-ais-target/dialog-ais-target.component';
import type { IWidgetHistoryChartDialogData, WidgetHistoryChartDialogComponent } from '../../kip-ui/widget-host/widget-history-chart-dialog/widget-history-chart-dialog.component';

@Injectable({
  providedIn: 'root'
})
export class DialogService {
  private dialog = inject(MatDialog);


  public openFrameDialog(data: DialogComponentData, fullscreen: boolean): Observable<boolean> {
    switch (data.component) {
      case 'select-widget':
        data.componentType = WidgetsListComponent;
        break;
      case 'upgrade-config':
        data.componentType = UpgradeConfigComponent;
        break;
      case 'ais-target':
        data.componentType = DialogAisTargetComponent;
        break;
    }

    return this.dialog.open(DialogFrameComponent,
      {
        data: data,
        height: fullscreen ? "calc(100% - 30px)" : "",
        width: fullscreen ? "calc(100% - 30px)" : "",
        maxWidth: fullscreen ? "100%" : "",
        maxHeight: fullscreen ? "100%" : "",
      }
    ).afterClosed();
  }

  public openAisDetailDialog(data: DialogComponentData): Observable<boolean> {
    return this.dialog.open(DialogFrameComponent,
      {
        panelClass: 'ais-dialog-panel',
        data: data,
        height: "",
        width: "",
        maxWidth: "",
        maxHeight: "",
      }
    ).afterClosed();
  }

  public openConfirmationDialog(data: DialogConfirmationData): Observable<boolean> {
    return this.dialog.open(DialogConfirmationComponent,
      {
        data: data,
        minWidth: "35vw",
        minHeight: "25vh",
      }
    ).afterClosed();
  }

  public openNameDialog(data: DialogNameData): MatDialogRef<DialogNameComponent> {
    return this.dialog.open(DialogNameComponent,
      {
        data: data,
        minWidth: "20vw",
        minHeight: "20vh",
        disableClose: false,
      }
    );
  }

  public openDashboardPageEditorDialog(data: DialogDashboardPageEditorData): MatDialogRef<DialogDashboardPageEditorComponent> {
    return this.dialog.open(DialogDashboardPageEditorComponent,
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
   * Opens the options dialog of a widget.
   *
   * @param config The config to edit.
   * @param title Title of the dialog, 'Widget Options' by default.
   * @returns The dialog; it closes with the new config when the user saves.
   * @example
   * const dialog = this.dialog.openWidgetOptions(config, 'Container Options');
   */
  public openWidgetOptions(config: IWidgetSvcConfig, title?: string): MatDialogRef<RootModalWidgetConfigComponent> {
    const dialogRef = this.dialog.open(RootModalWidgetConfigComponent,
      {
        data: config,
        minWidth: "50vw",
        maxWidth: "90vw",
        closeOnNavigation: true,
      }
    );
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
    return this.dialog.open(WidgetHistoryChartDialogComponent,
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
