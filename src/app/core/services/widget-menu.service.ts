import { inject, Service } from '@angular/core';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { WidgetHostBottomSheetComponent, WidgetMenuData } from '../components/widget-host-bottom-sheet/widget-host-bottom-sheet.component';
import { cancelPendingWidgetMove } from '../utils/gridstack.util';
import { DashboardService } from './dashboard.service';
import { uiEventService } from './uiEvent.service';

/** The edit menu of widgets and groups: Duplicate, Copy, Cut and Delete. For an empty area of a group, also Add and Paste. */
@Service()
export class WidgetMenuService {
  private readonly _bottomSheet = inject(MatBottomSheet);
  private readonly _dashboard = inject(DashboardService);
  private readonly _uiEvent = inject(uiEventService);
  private _isOpen = false;

  /**
   * Opens the menu in edit mode, and runs the chosen action on the widget. Ends the move that the press had
   * started. Does nothing while a menu is already open or a widget is being moved.
   *
   * @param element The widget's element, or any element inside it.
   * @param uuid The widget's UUID.
   * @param emptyArea For a press on an empty area of a group: where, in pixels from the top left corner of the window.
   * @example
   * this.widgetMenu.open(this.host.nativeElement, this.widgetProperties().uuid);
   */
  public open(element: Element, uuid: string, emptyArea?: { x: number; y: number }): void {
    if (this._dashboard.isDashboardStatic() || this._uiEvent.isDragging() || this._isOpen) return;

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
