import { Component, inject } from '@angular/core';
import { MAT_BOTTOM_SHEET_DATA, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MatDivider } from '@angular/material/divider';
import { MatIcon } from '@angular/material/icon';
import { MatActionList, MatListItem, MatListItemIcon, MatListSubheaderCssMatStyler } from '@angular/material/list';

/** An action of a profile or template (CF-B2, CF-A2). */
export interface IConfigurationAction {
  key: string;
  label: string;
  icon: string;
  /** The actions of a second group follow a line. */
  group: 1 | 2;
}

/** What the sheet shows: the entry's name, and its actions. */
export interface IConfigurationActionsData {
  name: string;
  actions: readonly IConfigurationAction[];
}

/**
 * The actions of one profile or template, in a bottom sheet (CF-B2, CF-A2, CF-S3): its name, then its actions in two
 * groups. It closes with the key of the action chosen; Escape closes it with none.
 */
@Component({
  selector: 'configuration-actions',
  templateUrl: './configuration-actions.component.html',
  styleUrl: './configuration-actions.component.scss',
  imports: [MatActionList, MatListItem, MatListItemIcon, MatListSubheaderCssMatStyler, MatIcon, MatDivider]
})
export class ConfigurationActionsComponent {
  private readonly sheet = inject<MatBottomSheetRef<ConfigurationActionsComponent, string>>(MatBottomSheetRef);
  protected readonly data = inject<IConfigurationActionsData>(MAT_BOTTOM_SHEET_DATA);

  protected choose(key: string): void {
    this.sheet.dismiss(key);
  }
}
