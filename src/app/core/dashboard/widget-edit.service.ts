import { inject, Service } from '@angular/core';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { cloneDeep } from 'lodash-es';
import { WidgetHostBottomSheetComponent, WidgetMenuData } from '../../kip-ui/widget-host/widget-host-bottom-sheet/widget-host-bottom-sheet.component';
import type { WidgetConfig } from '../widget/widget-config';
import { cancelPendingWidgetMove } from './gridstack.util';
import { DashboardService } from './dashboard.service';
import { ToastService } from '../ui/toast.service';
import { DialogService } from '../ui/dialog.service';
import { WidgetService } from '../widget/widget.service';
import { DragStateService } from './drag-state.service';

/**
 * What edit mode does with a widget or a group: opens its menu or its options. Only one is open at a time, and
 * none on a locked dashboard.
 */
@Service({ autoProvided: false })
export class WidgetEditService {
  private readonly _bottomSheet = inject(MatBottomSheet);
  private readonly _dialog = inject(DialogService);
  private readonly _dashboard = inject(DashboardService);
  private readonly _drag = inject(DragStateService);
  private readonly _widgets = inject(WidgetService);
  private readonly _toast = inject(ToastService);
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
    if (!this._dashboard.isEditMode() || this._drag.isDragging() || this._isOpen) return;

    cancelPendingWidgetMove(element);
    const data: WidgetMenuData = emptyArea ? { emptyArea: { canPaste: !!this._dashboard.widgetClipboard() } } : {};
    const sheet = this._bottomSheet.open(WidgetHostBottomSheetComponent, { data });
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
   * Opens the options dialog on a copy of the config: a canceled dialog changes nothing. A widget with nothing to set
   * says so in a toast instead.
   *
   * @param type The widget's type, e.g. `widget-numeric`: it says what can be set.
   * @param config The widget's current config.
   * @param save Gets the new config, only when the user saves.
   * @param title Title of the dialog, when it is not the one of a widget: "<its title> · Options" (`subjectOf()`).
   * @returns Settles once the dialog is open, or cannot be.
   * @example
   * this.widgetEdit.openOptions(this.widgetProperties().type, this.runtime.options(), saved => this.applyRuntimeConfig(saved));
   */
  public async openOptions(type: string, config: WidgetConfig | undefined, save: (config: WidgetConfig) => void, title?: string): Promise<void> {
    if (!config || !this._dashboard.isEditMode() || this._isOpen) return;

    this._isOpen = true;
    const definition = this._widgets.getDefinition(type);
    let dialog: Awaited<ReturnType<DialogService['openWidgetOptions']>>;
    try {
      const subject = title ? undefined : subjectOf(config, definition?.name);
      dialog = await this._dialog.openWidgetOptions(cloneDeep(config), title ?? (subject && 'Options'), definition?.config, subject);
    } catch (error) {
      this._isOpen = false;
      console.error('[WidgetEditService] Failed to load the options dialog', error);
      this._toast.show('The options could not be loaded. Please try again.', 0, false, 'problem');
      return;
    }
    if (!dialog) {
      this._isOpen = false;
      this._toast.show(`${definition?.name ?? 'This widget'} has no options.`);
      return;
    }
    dialog.afterClosed().subscribe(saved => {
      this._isOpen = false;
      if (!saved) return;
      save(saved);
      this._dashboard.draftChanged.update(count => count + 1);
    });
    // The edit may have ended while the dialog was loading.
    if (!this._dashboard.isEditMode()) dialog.close();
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

/**
 * What a widget's options are about, before "· Options": its own title, else the name of its type.
 *
 * @param config The widget's config.
 * @param name The name of its type, as Add Widget shows it.
 * @returns The subject; undefined when the widget has neither.
 * @example subjectOf({ title: 'Depth' }, 'Numeric') // 'Depth'
 */
function subjectOf(config: WidgetConfig, name: string | undefined): string | undefined {
  const own = typeof config.title === 'string' ? config.title.trim() : '';
  return own || name || undefined;
}
