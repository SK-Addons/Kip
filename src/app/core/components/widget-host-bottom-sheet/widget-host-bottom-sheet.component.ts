import { Component, inject } from '@angular/core';
import { MatBottomSheetRef, MAT_BOTTOM_SHEET_DATA } from '@angular/material/bottom-sheet';
import { MatListModule } from '@angular/material/list';
import { MatIconModule } from '@angular/material/icon';

export interface WidgetMenuData {
  /** Adds a Close entry, where a tap outside cannot close the menu. */
  showCancel?: boolean;
  /** The menu is for an empty area of a container: it also adds widgets there. */
  emptyArea?: { canPaste: boolean };
}

@Component({
  selector: 'widget-host-bottom-sheet',
  standalone: true,
  imports: [ MatListModule, MatIconModule],
  templateUrl: './widget-host-bottom-sheet.component.html',
  styleUrl: './widget-host-bottom-sheet.component.scss'
})
export class WidgetHostBottomSheetComponent {
  private _bottomSheetRef =
    inject<MatBottomSheetRef<WidgetHostBottomSheetComponent>>(MatBottomSheetRef);
  public data = inject<WidgetMenuData | null>(MAT_BOTTOM_SHEET_DATA);
  showCancel = !!this.data?.showCancel;

  clickAction(action: string) {
    this._bottomSheetRef.dismiss(action);
  }
}
