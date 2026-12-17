import { inject, Service } from '@angular/core';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { cloneDeep } from 'lodash-es';
import { WidgetHostBottomSheetComponent, WidgetMenuData } from '../components/widget-host-bottom-sheet/widget-host-bottom-sheet.component';
import type { IWidgetSvcConfig } from '../interfaces/widgets-interface';
import { cancelPendingWidgetMove } from '../utils/gridstack.util';
import { DashboardService } from './dashboard.service';
import { DialogService } from './dialog.service';
import { uiEventService } from './uiEvent.service';

/**
 * What edit mode does with a widget or a group: opens its menu or its options. Only one is open at a time, and
 * none on a locked dashboard.
 */
@Service()
export class WidgetEditService {
  private readonly _bottomSheet = inject(MatBottomSheet);
  private readonly _dialog = inject(DialogService);
  private readonly _dashboard = inject(DashboardService);
  private readonly _uiEvent = inject(uiEventService);
  private _isOpen = false;

  /**
   * Opens the menu (Duplicate, Copy, Cut and Delete; for an empty area of a group, also Add and Paste) and runs
   * the chosen action on the widget. Ends the move that the press had started. Does nothing while a widget is
   * being moved.
   *
   * @param element The widget's element, or any element inside it.
   * @param uuid The widget's UUID.
   * @param emptyArea For a press on an empty area of a group: where, in pixels from the top left corner of the window.
   * @example
   * this.widgetEdit.openMenu(this.host.nativeElement, this.widgetProperties().uuid);
   */
  public openMenu(element: Element, uuid: string, emptyArea?: { x: number; y: number }): void {
    if (!this._dashboard.isEditMode() || this._uiEvent.isDragging() || this._isOpen) return;

    cancelPendingWidgetMove(element);
    const isLinuxFirefox = /Linux/.test(navigator.platform) && /Firefox/.test(navigator.userAgent);
    const data: WidgetMenuData = {
      showCancel: isLinuxFirefox,
      ...(emptyArea && { emptyArea: { canPaste: !!this._dashboard.widgetClipboard() } })
    };
    const sheet = this._bottomSheet.open(WidgetHostBottomSheetComponent, { disableClose: isLinuxFirefox, data });
    this._isOpen = true;
    sheet.afterDismissed().subscribe(action => {
      this._isOpen = false;
      if (emptyArea && (action === 'add' || action === 'paste')) {
        this._dashboard.fillGroup(uuid, action, emptyArea);
      } else {
        this.run(action, uuid);
      }
    });
  }

  /**
   * Opens the options dialog on a copy of the config: a canceled dialog changes nothing.
   *
   * @param config The widget's current config.
   * @param save Gets the new config, only when the user saves.
   * @param title Title of the dialog, when it is not the one of a widget.
   * @example
   * this.widgetEdit.openOptions(this.runtime.options(), saved => this.applyRuntimeConfig(saved));
   */
  public openOptions(config: IWidgetSvcConfig | undefined, save: (config: IWidgetSvcConfig) => void, title?: string): void {
    if (!config || !this._dashboard.isEditMode() || this._isOpen) return;

    const dialog = this._dialog.openWidgetOptions(cloneDeep(config), title);
    this._isOpen = true;
    dialog.afterClosed().subscribe((saved?: IWidgetSvcConfig) => {
      this._isOpen = false;
      if (saved) save(saved);
    });
  }

  private run(action: string | undefined, uuid: string): void {
    switch (action) {
      case 'delete':
        this._dashboard.deleteWidget(uuid);
        break;
      case 'duplicate':
        this._dashboard.duplicateWidget(uuid);
        break;
      case 'copy':
        this._dashboard.copyWidget(uuid);
        break;
      case 'cut':
        this._dashboard.cutWidget(uuid);
        break;
    }
  }
}
