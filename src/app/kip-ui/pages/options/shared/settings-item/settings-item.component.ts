import { Component } from '@angular/core';

/**
 * One setting of a `settings-section`: a block of Material 3 Expressive's segmented list, with its control and what
 * depends on it (`settings-dependent`). The first and the last block of a section round the group's corners.
 *
 * @example
 * <settings-item>
 *   <mat-slide-toggle [formField]="form.splitShellEnabled">Chartplotter mode</mat-slide-toggle>
 *   <settings-dependent>…</settings-dependent>
 * </settings-item>
 */
@Component({
  selector: 'settings-item',
  templateUrl: './settings-item.component.html',
  styleUrl: './settings-item.component.scss'
})
export class SettingsItemComponent {}
