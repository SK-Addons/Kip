import { FOCUS_MONITOR_DEFAULT_OPTIONS, FocusMonitorDetectionMode, type FocusMonitorOptions } from '@angular/cdk/a11y';
import { inject, type Provider } from '@angular/core';
import { MAT_BOTTOM_SHEET_DEFAULT_OPTIONS, type MatBottomSheetConfig } from '@angular/material/bottom-sheet';
import { MAT_DIALOG_DEFAULT_OPTIONS, MatDialogConfig } from '@angular/material/dialog';
import { InputInUseService } from '../input/input-in-use.service';

/**
 * The defaults of every dialog and bottom sheet, and how Material shows the focus. Material reads them each time one
 * opens, so where the focus goes follows what the user acts with at that moment.
 *
 * @returns The providers, for the app.
 * @example bootstrapApplication(AppComponent, { providers: [provideOverlayDefaults()] });
 */
export function provideOverlayDefaults(): Provider[] {
  return [
    // A focus that KIP gives shows as the user's last action would: with the keyboard only, not after a click or a touch.
    { provide: FOCUS_MONITOR_DEFAULT_OPTIONS, useValue: { detectionMode: FocusMonitorDetectionMode.EVENTUAL } satisfies FocusMonitorOptions },
    {
      provide: MAT_DIALOG_DEFAULT_OPTIONS,
      useFactory: (): MatDialogConfig => {
        const input = inject(InputInUseService);
        return {
          // These options replace Material's defaults: they start from them, or the dialogs lose their role, and the focus
          // no longer returns to what opened them.
          ...new MatDialogConfig(),
          closeOnNavigation: false, // the close requests close a dialog: see ShortcutsService
          backdropClass: 'dialogBackdrop',
          // The main field or button (`cdkFocusInitial`), else the first; the dialog itself after a touch.
          get autoFocus() { return input.isTouch() ? 'dialog' : 'first-tabbable'; }
        };
      }
    },
    // Bottom sheets (widget and dashboard menus, Data Inspector details): the dialogs' darker backdrop,
    // so the sheet stands out from the page under it.
    {
      provide: MAT_BOTTOM_SHEET_DEFAULT_OPTIONS,
      useFactory: (): MatBottomSheetConfig => {
        const input = inject(InputInUseService);
        return {
          backdropClass: 'dialogBackdrop',
          restoreFocus: true,
          // The first action with the keyboard only: Material's lists show a focus wherever it comes from.
          get autoFocus() { return input.isKeyboard() ? 'first-tabbable' : 'dialog'; }
        };
      }
    }
  ];
}
