import { Component } from '@angular/core';

/**
 * What depends on the switch above it in a `settings-item`: lined up with the switch's label, 64px in, in the width
 * left, on every screen. Greying it while the switch is off is up to its controls (their field's `disabled` rule).
 *
 * @example
 * <mat-slide-toggle [formField]="form.splitShellEnabled">Chartplotter mode</mat-slide-toggle>
 * <settings-dependent>
 *   <mat-slide-toggle [formField]="form.splitShellSwipeDisabled">Disable swipe gestures over the chart</mat-slide-toggle>
 * </settings-dependent>
 */
@Component({
  selector: 'settings-dependent',
  templateUrl: './settings-dependent.component.html',
  styleUrl: './settings-dependent.component.scss'
})
export class SettingsDependentComponent {}
