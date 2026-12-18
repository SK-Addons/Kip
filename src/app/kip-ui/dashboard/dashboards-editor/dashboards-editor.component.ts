import { Component, inject, OnDestroy } from '@angular/core';
import { GestureDirective, WIDGET_EDIT_LONG_PRESS_MS } from '../../../core/directives/gesture.directive';
import { Dashboard, DashboardService } from '../../../core/services/dashboard.service';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { DialogService } from '../../../core/services/dialog.service';
import { CdkDropList, CdkDrag, CdkDragDrop, moveItemInArray } from '@angular/cdk/drag-drop';
import { DashboardsBottomSheetComponent } from '../dashboards-bottom-sheet/dashboards-bottom-sheet.component';
import { MatBottomSheet, MatBottomSheetModule } from '@angular/material/bottom-sheet';
import { DragStateService } from '../../../core/services/drag-state.service';

/**
 * Hold (ms) before a finger moves a dashboard tile, as gridstack waits on the dashboard: a quick swipe
 * over the tiles opens the side menus instead. A mouse moves the tile at once.
 */
const TOUCH_DRAG_DELAY_MS = 300;

@Component({
  selector: 'dashboards-editor',
  imports: [MatBottomSheetModule, MatButtonModule, MatIconModule, CdkDropList, CdkDrag, GestureDirective],
  templateUrl: './dashboards-editor.component.html',
  styleUrl: './dashboards-editor.component.scss'
})
export class DashboardsEditorComponent implements OnDestroy {
  protected readonly pageTitle = 'Dashboards';
  private _bottomSheet = inject(MatBottomSheet);
  protected _dashboard = inject(DashboardService);
  private _drag = inject(DragStateService);
  private _dialog = inject(DialogService);
  protected readonly dragStartDelay = { touch: TOUCH_DRAG_DELAY_MS, mouse: 0 };
  /** As for the widgets on the dashboard: time to start moving a tile after the hold, before its menu opens. */
  protected readonly longPressMs = WIDGET_EDIT_LONG_PRESS_MS;
  /** True while the options of a dashboard are open */
  private _optionsOpen = false;

  protected addDashboard(): void {
    this._dialog.openDashboardPageEditorDialog({
      title: 'New Dashboard',
      name: `Dashboard ${this._dashboard.dashboards().length + 1}`,
      icon: 'dashboard-dashboard',
      confirmBtnText: 'Create',
      cancelBtnText: 'Cancel'
    }).afterClosed().subscribe(data => {
      if (!data) { return } //clicked cancel
      this._dashboard.add(data.name, [], data.icon, data.collapseSplitShell);
    });
  }

  protected openMenu(index: number): void {
    this.cancelPendingDrag();
    this._bottomSheet.open(DashboardsBottomSheetComponent).afterDismissed().subscribe(action => {
      switch (action) {
        case 'delete':
          this.deleteDashboard(index);
          break;

        case 'duplicate':
          this.duplicateDashboard(index, `${this._dashboard.dashboards()[index].name}`);
          break;

        default:
          break;
      }
    });
  }

  protected editDashboard(itemIndex: number): void {
    const dashboard = this._dashboard.dashboards()[itemIndex];
    // The Enter key can come twice before the dialog takes the focus: a second dialog would undo what is saved in the first.
    if (!dashboard || this._optionsOpen) {
      return;
    }
    this._optionsOpen = true;
    this._dialog.openDashboardPageEditorDialog({
      title: 'Dashboard Options',
      name: dashboard.name ?? '',
      icon: dashboard.icon || 'dashboard-dashboard',
      confirmBtnText: 'Save',
      cancelBtnText: 'Cancel',
      collapseSplitShell: dashboard.collapseSplitShell ?? false
    }).afterClosed().subscribe(data => {
      this._optionsOpen = false;
      if (!data) { return } //clicked cancel
      this._dashboard.update(itemIndex, data.name, data.icon, data.collapseSplitShell);
    });
  }

  protected deleteDashboard(index: number): void {
    this._dashboard.delete(index);
  }

  protected duplicateDashboard(itemIndex: number, currentName: string): void {
    const originalDashboard = this._dashboard.dashboards()[itemIndex];
    this._dialog.openDashboardPageEditorDialog({
      title: 'Duplicate Dashboard',
      name: `${currentName} copy`,
      icon: originalDashboard.icon || 'dashboard-dashboard',
      confirmBtnText: 'Save',
      cancelBtnText: 'Cancel',
      collapseSplitShell: originalDashboard.collapseSplitShell ?? false
    }).afterClosed().subscribe(data => {
      if (!data) { return } //clicked cancel
      this._dashboard.duplicate(itemIndex, data.name, data.icon, data.collapseSplitShell);
    });
  }

  protected drop(event: CdkDragDrop<Dashboard[]>): void {
    this._dashboard.dashboards.update(dashboards => {
      const updatedDashboards = [...dashboards];
      moveItemInArray(updatedDashboards, event.previousIndex, event.currentIndex);

      // Update active dashboard index if it was affected by the move
      const currentActive = this._dashboard.activeDashboard();
      if (currentActive === null) {
        return updatedDashboards;
      }
      if (currentActive === event.previousIndex) {
        // Active item was moved to new position
        this._dashboard.activeDashboard.set(event.currentIndex);
      } else if (currentActive > event.previousIndex && currentActive <= event.currentIndex) {
        // Active item shifted down due to move
        this._dashboard.activeDashboard.set(currentActive - 1);
      } else if (currentActive < event.previousIndex && currentActive >= event.currentIndex) {
        // Active item shifted up due to move
        this._dashboard.activeDashboard.set(currentActive + 1);
      }
      return updatedDashboards;
    });
  }

  /** The CDK sends no end when the page is left during a move. */
  ngOnDestroy(): void {
    this.setDragging(false);
  }

  protected setDragging(isDragging: boolean): void {
    this._drag.isDragging.set(isDragging);
  }

  /** Without it, the tile follows the pointer behind the menu. The CDK has no call for it: it waits for these events. */
  private cancelPendingDrag(): void {
    ['mouseup', 'touchend'].forEach(type => document.dispatchEvent(new Event(type)));
  }
}
