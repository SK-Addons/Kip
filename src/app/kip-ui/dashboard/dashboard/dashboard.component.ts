import { AfterViewInit, Component, DestroyRef, ElementRef, inject, OnDestroy, viewChild, effect, untracked, signal, computed } from '@angular/core';
import { GestureDirective, GesturePoint, TOUCH_DOUBLE_TAP_MS } from '../../../core/input/gesture.directive';
import { KipResizeObserverDirective } from '../../../core/utils/kip-resize-observer.directive';
import { GridstackComponent, NgGridStackNode, NgGridStackWidget, NgGridStackOptions, elementCB, GridItemCompHTMLElement, nodesCB } from 'gridstack/dist/angular';
import { GridItemHTMLElement, GridStack, GridStackNode, GridStackOptions } from 'gridstack';
import { Dashboard, DashboardService, type TGroupPlace } from '../../../core/dashboard/dashboard.service';
import { DashboardScrollerComponent } from "../dashboard-scroller/dashboard-scroller.component";
import { UUID } from '../../../core/utils/uuid.util';
import { ToastService } from '../../../core/ui/toast.service';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { afterPaint } from '../after-paint.util';
import { DialogService, type IWidgetChoice } from '../../../core/ui/dialog.service';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { fromEvent } from 'rxjs';
import { DragStateService } from '../../../core/dashboard/drag-state.service';
import { WidgetService } from '../../../core/widget/widget.service';
import { widgetSize, type WidgetDefinition } from '../../../core/widget/widget-definition';
import { pluginsMet } from '../../../core/widget/widget-plugins.util';
import type { WidgetConfig } from '../../../core/widget/widget-config';
import cloneDeep from 'lodash-es/cloneDeep';
import { Router } from '@angular/router';
import { WidgetHost2Component } from '../../../widget-kit/host/widget-host2/widget-host2.component';
import { groupWidget } from '../../../widgets/group/group-widget.definition';
import { GroupWidgetComponent } from '../../../widgets/group/group-widget.component';
import { DashboardClipboardBottomSheetComponent } from '../dashboard-clipboard-bottom-sheet/dashboard-clipboard-bottom-sheet.component';
import { adoptWidgetView, findGridItem, findGroups, findNearestFreePlace, findNextPlace, findNextSize, GroupGridEngine, syncGroupCellHeight, watchGridHold } from '../../../core/dashboard/gridstack.util';
import { signalDragHold } from '../../../core/input/drag-hold.directive';
import { EditKeysDirective, type IArrowStep } from './edit-keys.directive';
import { hideHandlesAround, isTooSmallForHandles, showHandlesAround } from './handles-out.util';
import { PluginConfigClientService } from '../../../core/plugin/plugin-config-client.service';
import { DataService } from '../../../core/data/data.service';

/** Marks the group under a moved widget when it has no room for it, see `_grid-edit.scss`. */
const FULL_GROUP_CLASS = 'kip-group-full';
/** Marks the widget or group that was pressed last: on a touch screen, the only one that shows its controls. */
const CHOSEN_CLASS = 'kip-chosen';
/**
 * Marks it during a double tap: on a touch screen, its controls have just shown under the finger, and let the second
 * tap reach what is under them.
 */
const JUST_CHOSEN_CLASS = 'kip-just-chosen';

/** How long (ms) a button of the empty dashboard stays lit before its action. */
const TAP_LIGHT_MS = 150;

@Component({
  selector: 'dashboard',
  imports: [GridstackComponent, DashboardScrollerComponent, MatIconModule, MatButtonModule, GestureDirective, KipResizeObserverDirective, EditKeysDirective],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
  host: {
    '(document:mouseup)': 'onPointerRelease()'
  }
})
export class DashboardComponent implements AfterViewInit, OnDestroy {
  private readonly toast = inject(ToastService);
  private readonly _dialog = inject(DialogService);
  private readonly _bottomSheet = inject(MatBottomSheet);
  protected readonly dashboard = inject(DashboardService);
  private readonly data = inject(DataService);
  /** True while the connection to Signal K is lost: the dashboard shows one veil. */
  protected readonly dataStreamLost = computed(() => this.data.dataStreamLost().lost);
  private readonly _destroyRef = inject(DestroyRef);
  private readonly _drag = inject(DragStateService);
  private readonly _pluginConfig = inject(PluginConfigClientService);
  private readonly _widgets = inject(WidgetService);
  protected readonly _router = inject(Router);
  protected readonly gridIsEmpty = signal<boolean>(true);
  private readonly _gridstack = viewChild.required<GridstackComponent>('grid');
  private readonly _editKeys = viewChild.required(EditKeysDirective);
  private _previousEditMode = false;
  /** The dashboard the grid shows, and the saved widgets it was loaded from. */
  private _loadedIndex: number | null = null;
  private _loadedId: string | null = null;
  private _loadedConfiguration: Dashboard['configuration'] = undefined;
  /** Another dashboard is active, and its widgets are not loaded yet. */
  private _switchPending = false;

  private subGridOptions: GridStackOptions = {
    cellHeight: 'initial', // the styles give a group the cells of the dashboard
    column: 'auto', // as many as the group covers; GroupWidgetComponent does the same for the rows
    layout: 'none', // widgets keep their place and size when the group is resized
    engineClass: GroupGridEngine,
    acceptWidgets: true,
    subGridDynamic: false,
    // Performance: see animate in gridOptions. In edit mode, the dashboard's animation reaches the group's widgets.
    animate: false,
    class: 'group-container'
  };

  protected readonly gridOptions = signal<NgGridStackOptions>({
    column: 24,
    row: 24,
    cellHeight: 'fill', // the 24 rows always share the full height
    margin: 4,
    mode: 'float',
    resizable: { handles: 'ne,nw,se,sw' }, // _grid-edit.scss chooses the corners of widgets and groups
    acceptWidgets: true,
    subGridDynamic: false,
    subGridOpts: this.subGridOptions,
    // Performance: widgets glide to their new place in edit mode only (see the edit mode effect). The animation
    // changes their size frame by frame, so outside edit mode each window resize (full screen, rotation, side
    // panel) would lay out the whole dashboard and refit every widget for 0.3 s.
    animate: false,
    children: []
  });
  /** Groups without enough room for the widget being moved. */
  private _refusingGroups: GridStackNode[] = [];
  /** The widget or group pressed last, see `choose()`. */
  protected readonly chosenItem = signal<HTMLElement | null>(null);
  private _justChosenTimer?: ReturnType<typeof setTimeout>;
  private _tapTimer?: ReturnType<typeof setTimeout>;
  /** The button of the empty dashboard that was just tapped. */
  protected readonly tapped = signal<'edit' | 'help' | null>(null);

  constructor() {
    // Before gridstack ends the move: it listens on the document. For a touch, it sends a mouseup too, only for
    // the finger that moves the widget.
    fromEvent(window, 'mouseup', { capture: true })
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.returnRefusedWidget());

    // After gridstack has moved the widget. Its own drag event does not come while a group refuses the widget.
    fromEvent(window, 'mousemove')
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.showFullGroup());

    // A finger has held a widget long enough to move or resize it. Watched in edit mode only: the widgets change
    // their classes as their data comes.
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    effect(onCleanup => {
      if (this.dashboard.isEditMode()) onCleanup(watchGridHold(host, signalDragHold));
    });

    GridstackComponent.registerComponents([
      WidgetHost2Component,
      GroupWidgetComponent
    ]);

    effect(() => {
      const isEditMode = this.dashboard.isEditMode();

      untracked(() => {
        if (this._previousEditMode !== isEditMode) {
          this._previousEditMode = isEditMode;
          try {
            const gridCmp = this._gridstack();
            gridCmp.grid?.setStatic(!isEditMode);
            gridCmp.grid?.setAnimation(isEditMode);
          } catch { /* ignore if grid not ready */ }
          if (!isEditMode) this.choose(null);
        }
      });
    });

    // Another dashboard, or the saved one changed (configuration read again, replaced): the grid shows it. Its
    // own Save gives back the widgets the grid shows, and an edit in progress keeps the grid as it is: it saves
    // to its dashboard by id, wherever the list moved it.
    effect(onCleanup => {
      const activeIdx = this.dashboard.activeDashboard();
      const configuration = activeIdx === null ? undefined : this.dashboard.dashboards()[activeIdx]?.configuration;
      // Tracked: what changed during an edit shows once it ends.
      const editing = this.dashboard.isEditMode();

      untracked(() => {
        if (activeIdx === null || activeIdx === undefined) return;
        if (editing) {
          // An edit that starts before the widgets are there is for the new dashboard.
          if (this._switchPending) this.loadDashboard(activeIdx);
          else this.followEditedDashboard();
          return;
        }
        this._switchPending = false;
        if (activeIdx === this._loadedIndex && configuration === this._loadedConfiguration) return;
        this._switchPending = this._loadedId !== null && this.dashboard.dashboards()[activeIdx]?.id !== this._loadedId;
        // Creating the widgets blocks the page, long enough to see on a slow device: the position indicator is drawn
        // first, so that it answers the swipe at once.
        if (this._switchPending) onCleanup(afterPaint(() => this.loadDashboard(activeIdx)));
        else this.loadDashboard(activeIdx);
      });
    });

    // Options saved in an edit change no grid: the draft follows them.
    effect(() => {
      this.dashboard.draftChanged();
      untracked(() => this.publishDraft());
    });
  }

  ngAfterViewInit(): void {
    this._gridstack().grid?.setStatic(!this._previousEditMode);
    this._gridstack().grid?.setAnimation(this._previousEditMode);
    this.syncGridEmptyState();

    this.dashboard.widgetAction$.pipe(takeUntilDestroyed(this._destroyRef)).subscribe(action => {
      const gridCmp = this._gridstack();
      if (!gridCmp.grid) return;
      const item = findGridItem(gridCmp.grid, action.id);
      if (!item) return;
      switch (action.operation) {
        case 'delete':
          this.deleteWidget(item);
          break;
        case 'duplicate':
          this.duplicateWidget(item);
          break;
        case 'copy':
          this.copyWidget(item);
          break;
        case 'cut':
          this.copyWidget(item);
          this.deleteWidget(item);
          break;
        case 'add':
        case 'paste':
          this.fillGroup(item, action.operation, action.point);
          break;
        default:
          break;
      }
      this.publishDraft();
    });

    this.dashboard.editRequest$.pipe(takeUntilDestroyed(this._destroyRef)).subscribe(request => {
      if (request === 'add') this.addFromKeyboard();
      else if (request === 'save') this.saveLayoutChanges();
      else this.cancelLayoutChanges();
    });
  }

  /**
   * Load a dashboard from configuration in batch mode
   * @param {number} dashboardId the ID of the dashboard to load
   *
   * @memberof DashboardComponent
   */
  private loadDashboard(dashboardId: number): void {
    if (this._destroyRef.destroyed) return;
    const dashboard = this.dashboard.dashboards()[dashboardId];
    if (!dashboard) {
      console.error(`[Dashboard Component] No dashboard at index ${dashboardId}`);
      return;
    }
    const _gridstack = this._gridstack();
    // The first load can run before the grid is created: retry once this render is done.
    if (!_gridstack.grid) {
      queueMicrotask(() => this.loadDashboard(dashboardId));
      return;
    }
    this._switchPending = false;
    this._loadedIndex = dashboardId;
    this._loadedId = dashboard.id;
    this._loadedConfiguration = dashboard.configuration;
    // Batch load for a single DOM update eliminates one-frame empty dashboard flicker.
    const dashboardConfiguration = cloneDeep(dashboard.configuration ?? []);
    _gridstack.grid.batchUpdate();
    _gridstack.grid.load(dashboardConfiguration);
    _gridstack.grid.batchUpdate(false);
    this.syncGridEmptyState();
  }

  protected onInteractionStart(): void {
    const grid = this._gridstack().grid;
    if (grid) syncGroupCellHeight(grid);
    this._drag.isDragging.set(true);
  }

  /** A press chooses the widget or group under it. A press beside them chooses none. */
  protected onPress(event: Event): void {
    if (!this.dashboard.isEditMode()) return;
    const item = (event.target as Element).closest<HTMLElement>('.grid-stack-item');
    if (item !== this.chosenItem()) this.choose(item);
  }

  /**
   * Chooses one widget or group, or none. On a touch screen, only the chosen one shows its controls. A widget too
   * small to hold them shows them around it, with a mouse too.
   */
  protected choose(item: HTMLElement | null): void {
    const previous = this.chosenItem();
    if (previous) {
      previous.classList.remove(CHOSEN_CLASS, JUST_CHOSEN_CLASS);
      hideHandlesAround(previous);
    }
    clearTimeout(this._justChosenTimer);
    this.chosenItem.set(item);
    if (!item) return;
    item.classList.add(CHOSEN_CLASS, JUST_CHOSEN_CLASS);
    this._justChosenTimer = setTimeout(() => item.classList.remove(JUST_CHOSEN_CLASS), TOUCH_DOUBLE_TAP_MS);
    const grid = this._gridstack().grid;
    if (grid && isTooSmallForHandles(item)) showHandlesAround(item, grid.el);
  }

  protected onDragStart({ el }: elementCB): void {
    this.onInteractionStart();
    if (el.gridstackNode?.subGrid) return; // a moved group pushes the others, as widgets do between them
    this._refusingGroups = this.getGroups().filter(group =>
      group.el && !el.contains(group.el) && !group.locked && !this.getGroup(group.el)?.canTake(el.gridstackNode));
    // A widget pushes the others away from where it goes. It must not do that to a group it is dropped on.
    this._refusingGroups.forEach(group => { group.locked = true; });
  }

  /** Shows that the group under the moved widget has no room for it. */
  private showFullGroup(): void {
    if (!this._refusingGroups.length) return;
    const target = this.findGroupUnderMovedWidget();
    this._refusingGroups.forEach(group => group.el?.classList.toggle(FULL_GROUP_CLASS, group === target));
  }

  private getGroups(): GridStackNode[] {
    const grid = this._gridstack().grid;
    return grid ? findGroups(grid) : [];
  }

  /** Puts a widget back where it was when it is released over a group that has no room for it. */
  private returnRefusedWidget(): void {
    if (!this._refusingGroups.length) return;
    const target = this.findGroupUnderMovedWidget();
    const isRefused = !!target && this._refusingGroups.includes(target);
    // Escape is gridstack's way to cancel a move: it has no method for it.
    if (isRefused) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  }

  /** Of a group and the groups inside it, the innermost one under the middle of the moved widget. */
  private findGroupUnderMovedWidget(): GridStackNode | undefined {
    const dragged = document.querySelector('.ui-draggable-dragging');
    if (!dragged) return undefined;
    const { left, top, width, height } = dragged.getBoundingClientRect();
    const x = left + width / 2;
    const y = top + height / 2;
    return this.getGroups().filter(({ el }) => {
      if (!el || dragged.contains(el)) return false;
      const group = el.getBoundingClientRect();
      return x >= group.left && x <= group.right && y >= group.top && y <= group.bottom;
    }).at(-1);
  }

  protected onResizeStart({ event, el }: elementCB): void {
    this.onInteractionStart();
    const { clientX, clientY } = event as MouseEvent;
    const { left, right, top, bottom } = el.getBoundingClientRect();
    this.getGroup(el)?.startResize({ left: clientX - left < right - clientX, top: clientY - top < bottom - clientY });
  }

  protected onResize({ el }: elementCB): void {
    this.getGroup(el)?.followResize();
  }

  protected onDragStop({ el }: elementCB): void {
    this.onInteractionStop();
    void this.chooseAgain(el);
  }

  protected onResizeStop({ el }: elementCB): void {
    this.getGroup(el)?.stopResize();
    this.onInteractionStop();
    void this.chooseAgain(el);
  }

  /**
   * A moved or resized item stays chosen. Once it has its final place and size, a small one shows its controls around
   * it again, or inside it when it now has room.
   */
  private async chooseAgain(item: HTMLElement): Promise<void> {
    if (item !== this.chosenItem()) return;
    await Promise.allSettled(item.getAnimations().map(animation => animation.finished));
    if (item !== this.chosenItem()) return;
    this.choose(item);
    this._editKeys().focus(item); // lost when it went into a group, or out of one
  }

  private getWidget(item: GridItemHTMLElement): unknown {
    return (item as GridItemCompHTMLElement)._gridItemComp?.childWidget;
  }

  private getGroup(item: GridItemHTMLElement): GroupWidgetComponent | undefined {
    const widget = this.getWidget(item);
    return widget instanceof GroupWidgetComponent ? widget : undefined;
  }

  /** The options of the widget or group that has the keyboard focus. */
  protected openOptions(item: GridItemHTMLElement): void {
    const widget = this.getWidget(item);
    if (widget instanceof WidgetHost2Component || widget instanceof GroupWidgetComponent) widget.openOptions();
  }

  /** Its menu; the one of a group also adds and pastes in it, as a press on its empty area. */
  protected openMenu(item: GridItemHTMLElement): void {
    const widget = this.getWidget(item);
    if (widget instanceof GroupWidgetComponent) widget.openFullMenu();
    else if (widget instanceof WidgetHost2Component) widget.openMenu();
  }

  /** Moves or resizes it by one cell, in its own grid. The others stay where they are. */
  protected moveOrResize({ item, dx, dy, resize }: IArrowStep): void {
    const node = item.gridstackNode;
    const grid = this.getGridOf(item);
    if (!node || !grid) return;
    if (!resize) {
      const place = findNextPlace(grid, node, dx, dy);
      if (place) grid.update(item, place);
    } else {
      // A group keeps the room that its widgets take.
      const group = this.getGroup(item);
      group?.startResize({ left: false, top: false });
      const size = findNextSize(grid, node, dx, dy);
      if (size) grid.update(item, size);
      group?.stopResize();
    }
    void this.chooseAgain(item);
  }

  protected onInteractionStop(): void {
    this._refusingGroups.forEach(group => {
      delete group.locked;
      group.el?.classList.remove(FULL_GROUP_CLASS);
    });
    this._refusingGroups = [];
    // Clear the flag once any pending pointerup has been processed.
    setTimeout(() => this._drag.isDragging.set(false), 0);
  }

  /** Gridstack sends no dragstop when a widget is dropped in another grid (in or out of a group). */
  protected onPointerRelease(): void {
    if (!this._drag.isDragging()) return;
    this.onInteractionStop();
    const chosen = this.chosenItem();
    if (chosen) void this.chooseAgain(chosen);
  }

  /** Also called for the widgets of a group: gridstack sends all events to the dashboard's grid. */
  protected onGridItemsAdded({ nodes }: nodesCB): void {
    nodes.forEach(adoptWidgetView);
    this.syncGridEmptyState();
    this._editKeys().refresh();
    this.publishDraft();
  }

  protected onGridItemsChanged(): void {
    this.syncGridEmptyState();
    this._editKeys().refresh();
    this.publishDraft();
  }

  private syncGridEmptyState(): void {
    try {
      const items = this._gridstack().grid?.getGridItems?.() ?? [];
      const isEmpty = items.length === 0;
      this.gridIsEmpty.set(isEmpty);
    } catch {
      this.gridIsEmpty.set(true);
    }
  }

  protected saveDashboard(): void {
    const gridCmp = this._gridstack();
    if (!gridCmp.grid) return;
    if (this._loadedId === null) return;
    this.dashboard.saveLayout(this._loadedId, gridCmp.grid.save(false, false) as NgGridStackWidget[]);
    this._loadedConfiguration = this.dashboard.dashboards().find(dashboard => dashboard.id === this._loadedId)?.configuration;
  }

  protected saveLayoutChanges(): void {
    this.dashboard.setEditMode(false);
    this.saveDashboard();
    this.dashboard.notifyLayoutEditSaved();
  }

  /** The saved widgets come back; the datasets only the draft had stop with it. */
  protected cancelLayoutChanges(): void {
    const activeDashboard = this.dashboard.activeDashboard();
    if (activeDashboard !== null && activeDashboard !== undefined) {
      this.loadDashboard(activeDashboard);
    }
    this.dashboard.setEditMode(false);
    this.dashboard.notifyLayoutEditCanceled();
  }

  /**
   * The list changed during an edit (configuration read again after a conflict): the edit stays on its dashboard,
   * wherever it moved. A dashboard deleted elsewhere ends the edit, and the user is told.
   */
  private followEditedDashboard(): void {
    if (this._loadedId === null) return;
    const index = this.dashboard.dashboards().findIndex(dashboard => dashboard.id === this._loadedId);
    if (index < 0) {
      this.toast.error('This dashboard was deleted on another device. Your changes were not saved.');
      this.dashboard.setEditMode(false);
      this.dashboard.notifyLayoutEditCanceled();
      this._loadedIndex = null;
      return;
    }
    if (index !== this.dashboard.activeDashboard()) {
      this._loadedIndex = index;
      this.dashboard.activeDashboard.set(index);
    }
  }

  /** During an edit, gives the dashboard's widgets as the grid has them: their datasets record before Save. */
  private publishDraft(): void {
    const grid = this._gridstack().grid;
    if (!grid || !this.dashboard.isEditMode() || this._loadedId === null) return;
    this.dashboard.draft.set({ id: this._loadedId, widgets: grid.save(false, false) as NgGridStackWidget[] });
  }

  protected addNewWidget(point: GesturePoint): void {
    const grid = this._gridstack().grid;
    if (!grid || !this.dashboard.isEditMode()) return;
    // `true`: gridstack measures the grid in the window, as the press point is; the grid can sit beside the chartplotter.
    const { x, y } = grid.getCellFromPixel({ left: point.x, top: point.y }, true);
    if (this.dashboard.widgetClipboard()) {
      this.openClipboardBottomSheet(grid, x, y);
    } else {
      this.openAddWidgetDialog(grid, x, y);
    }
  }

  /** Adds a new widget, or pastes the copied one, as near as there is room to the widget that has or had the focus, in its grid. */
  private addFromKeyboard(): void {
    const item = this._editKeys().current;
    const grid = item ? this.getGridOf(item) : this._gridstack().grid;
    if (!grid || !this.dashboard.isEditMode()) return;
    const { x = 0, y = 0 } = item?.gridstackNode ?? {};
    if (this.dashboard.widgetClipboard()) {
      this.openClipboardBottomSheet(grid, x, y, true);
    } else {
      this.openAddWidgetDialog(grid, x, y, true);
    }
  }

  /** Adds a new widget, or pastes the copied one, in a group. */
  private fillGroup(group: GridItemHTMLElement, operation: 'add' | 'paste', point: TGroupPlace): void {
    const grid = group.gridstackNode?.subGrid;
    if (!grid || !this.isStillEditable(grid)) return;
    const anywhere = point === 'anywhere';
    const { x, y } = anywhere ? { x: 0, y: 0 } : grid.getCellFromPixel({ left: point.x, top: point.y }, true);
    if (operation === 'paste') {
      this.pasteCopiedWidget(grid, x, y);
    } else {
      this.openAddWidgetDialog(grid, x, y, anywhere);
    }
  }

  private openClipboardBottomSheet(grid: GridStack, x: number, y: number, anywhere = false): void {
    const sheetRef = this._bottomSheet.open(DashboardClipboardBottomSheetComponent);
    sheetRef.afterDismissed().subscribe(action => {
      switch (action) {
        case 'paste':
          if (this.isStillEditable(grid)) this.pasteCopiedWidget(grid, x, y);
          break;
        case 'clear':
          this.dashboard.clearWidgetClipboard();
          break;
        case 'add':
          if (this.isStillEditable(grid)) this.openAddWidgetDialog(grid, x, y, anywhere);
          break;
        default:
          break;
      }
    });
  }

  /** @param anywhere The cell is only where to start looking for room: from the keyboard, the user pressed no place. */
  private openAddWidgetDialog(grid: GridStack, x: number, y: number, anywhere = false): void {
    this._dialog.openAddWidgetDialog(choice => this.addChosenWidget(grid, choice, x, y, anywhere));
  }

  /**
   * Checks the widget chosen in the Add Widget dialog, then shows its options in the dialog and adds it. A check that
   * fails says why, and the list stays open for another choice. The list lets choose only a widget whose plugins are on:
   * they are read again here, in case one was turned off meanwhile.
   */
  private async addChosenWidget(grid: GridStack, choice: IWidgetChoice, x: number, y: number, anywhere = false): Promise<void> {
    const { widget } = choice;
    const needsPlugins = (widget.requiredPlugins?.length ?? 0) + (widget.anyOfPlugins?.length ?? 0) > 0;
    const states = needsPlugins ? await choice.whileLoading(this._pluginConfig.getPluginStates()) : null;
    if (needsPlugins && !pluginsMet(widget, states)) {
      this.toast.error(`“${widget.name}” was not added: its plugins are off. Open Add Widget again to see them.`);
      return;
    }

    // The checks can wait for the user: meanwhile, the edit can end and the group can be deleted.
    if (!this.isStillEditable(grid)) {
      choice.close();
      return;
    }
    await this.addWidgetToGrid(grid, choice, x, y, anywhere);
  }

  /** Tells the user when a place they chose is gone. A grid that gridstack has destroyed has no engine. */
  private isStillEditable(grid: GridStack): boolean {
    if (grid.engine && this.dashboard.isEditMode()) return true;
    this.toast.error('The widget was not added: its place is gone. Add it again in edit mode.');
    return false;
  }

  /**
   * Shows the options of the chosen widget before it exists, in the Add Widget dialog: Add adds it, configured, around
   * the pressed cell; Cancel adds nothing, and the back arrow goes back to the list. A dashboard without room for it
   * says so before the options show.
   */
  private async addWidgetToGrid(grid: GridStack, choice: IWidgetChoice, x: number, y: number, anywhere: boolean): Promise<void> {
    const { widget } = choice;
    if (!this.findWidgetPlace(grid, widget, x, y, anywhere)) {
      this.showNoPlaceFor(widget);
      return;
    }

    const isGroup = widget.selector === groupWidget.selector;
    const config = await choice.whileLoading(this.getNewWidgetConfig(widget, isGroup));
    if (!config) {
      this.toast.error(`“${widget.name}” could not be loaded. Try again.`);
      return;
    }
    // Loading the widget's code can take a moment: meanwhile, the edit can end and the group can be deleted.
    if (!this.isStillEditable(grid)) {
      choice.close();
      return;
    }

    let saved: WidgetConfig | undefined;
    try {
      saved = await choice.options(config, isGroup ? 'Container Options' : `New ${widget.name}`);
    } catch (error) {
      console.error('[Dashboard] Failed to load the options of a new widget', error);
      this.toast.error('The options could not be loaded. Try again.');
      return;
    }
    if (!saved || !this.isStillEditable(grid)) return;
    const place = this.findWidgetPlace(grid, widget, x, y, anywhere);
    if (place) {
      this._editKeys().focus(grid.addWidget(this.createNewWidget(widget, isGroup, place, saved)));
    } else {
      this.showNoPlaceFor(widget);
    }
  }

  /** The config the options of a new widget start from: its type's defaults; undefined when its code cannot be loaded. */
  private async getNewWidgetConfig(widget: WidgetDefinition, isGroup: boolean): Promise<WidgetConfig | undefined> {
    // A copy: the defaults are shared by every widget of the type.
    if (isGroup) return structuredClone(widget.config.DEFAULT_CONFIG);
    // Loads the widget's code first: options are no use for a widget that cannot be shown.
    return await this._widgets.getComponentType(widget.selector) ? structuredClone(widget.config.DEFAULT_CONFIG) : undefined;
  }

  private createNewWidget(widget: WidgetDefinition, isGroup: boolean, place: { x: number; y: number; w: number; h: number }, config: WidgetConfig): NgGridStackWidget {
    const id = UUID.create();
    const { minWidth, minHeight } = widgetSize(widget);
    return {
      ...place,
      minW: minWidth,
      minH: minHeight,
      id,
      component: isGroup ? groupWidget.selector : 'widget-host2',
      props: { widgetProperties: { type: widget.selector, uuid: id, config } },
      ...(isGroup && { subGridOpts: { children: [] } })
    };
  }

  private findWidgetPlace(grid: GridStack, widget: WidgetDefinition, x: number, y: number, anywhere: boolean): { x: number; y: number; w: number; h: number } | null {
    const size = widgetSize(widget);
    return this.findBestWidgetPlace(grid, x, y, size.minWidth, size.minHeight, size.defaultWidth, size.defaultHeight, !anywhere);
  }

  private showNoPlaceFor(widget: WidgetDefinition): void {
    this.toast.error(`No room for “${widget.name}” here. Move some widgets, or choose a larger empty area.`);
  }

  /**
   * Finds the biggest place for a widget that covers the cell (x, y), or without `mustCover` the nearest to it, from its
   * minimum to its maximum size.
   * The widget starts at that cell if it can, else further up or left: gridstack would push others.
   * Prefers larger area, then height, then width.
   */
  private findBestWidgetPlace(grid: GridStack, x: number, y: number, minW: number, minH: number, maxW: number, maxH: number, mustCover: boolean): { x: number; y: number; w: number; h: number } | null {
    const loW = Math.max(1, Math.floor(minW));
    const loH = Math.max(1, Math.floor(minH));
    const hiW = Math.min(grid.getColumn(), Math.max(loW, Math.floor(maxW)));
    const hiH = Math.max(loH, Math.floor(maxH));

    let best: { x: number; y: number; w: number; h: number } | null = null;

    for (let w = loW; w <= hiW; w++) {
      for (let h = loH; h <= hiH; h++) {
        const area = w * h;
        const bestArea = best ? best.w * best.h : 0;
        if (area < bestArea || (area === bestArea && best && h <= best.h)) continue;

        const place = findNearestFreePlace(grid, { x, y }, { w, h }, mustCover);
        if (place) best = { ...place, w, h };
      }
    }

    return best;
  }

  private duplicateWidget(item: GridItemHTMLElement): void {
    const node = item.gridstackNode as NgGridStackNode | undefined;
    const grid = this.getGridOf(item);
    if (!node || !grid) return;
    const newItem = this.dashboard.createWidgetCopy(this.withLiveChildren(node));
    if (!newItem) return;
    if (grid.willItFit(newItem)) {
      this._editKeys().focus(grid.addWidget(newItem));
    } else {
      this.showNoSpace(grid);
    }
  }

  private copyWidget(item: GridItemHTMLElement): void {
    this.dashboard.setWidgetClipboardFromNode(this.withLiveChildren(item.gridstackNode as NgGridStackNode));
  }

  private pasteCopiedWidget(grid: GridStack, x: number, y: number): void {
    const clipboard = this.dashboard.widgetClipboard();
    const newItem = clipboard && this.dashboard.createWidgetCopy(clipboard);
    if (!newItem) return;

    const place = findNearestFreePlace(grid, { x, y }, { w: newItem.w ?? 1, h: newItem.h ?? 1 });
    if (!place) {
      this.showNoSpace(grid);
      return;
    }
    this._editKeys().focus(grid.addWidget({ ...newItem, ...place }));
    this.dashboard.clearWidgetClipboard();
  }

  /** The grid that holds a widget: the dashboard's, or its group's. */
  private getGridOf(item: GridItemHTMLElement): GridStack | undefined {
    return item.gridstackNode?.grid ?? this._gridstack().grid;
  }

  /** A group's own options can be out of date: take its widgets from its running grid. */
  private withLiveChildren(node: NgGridStackNode): NgGridStackWidget {
    if (!node.subGrid && !node.subGridOpts) return node;
    return { ...node, subGridOpts: { children: this.getGroupChildren(node) } };
  }

  private showNoSpace(grid: GridStack): void {
    const place = grid.parentGridNode ? 'in this container' : 'on this dashboard';
    this.toast.error(`Not enough room ${place}. Move or resize some widgets.`);
  }

  private deleteWidget(item: GridItemHTMLElement): void {
    // The menu has given the focus back to the widget: it would go with it.
    const heir = item === document.activeElement ? this._editKeys().heirOf(item) : undefined;
    this.getGridOf(item)?.removeWidget(item);
    this._editKeys().focus(heir);
  }

  private getGroupChildren(node: NgGridStackNode): NgGridStackWidget[] {
    if (node.subGrid) {
      return node.subGrid.save(false, false) as NgGridStackWidget[];
    }
    return (node.subGridOpts?.children ?? []) as NgGridStackWidget[];
  }

  /**
   * Lights a button of the empty dashboard, then does its action. The action takes the button away: without the wait,
   * a tap would show nothing. Material's own ripple does not show either, as it starts only from the second tap.
   */
  protected tap(button: 'edit' | 'help'): void {
    if (this.tapped()) return;
    this.tapped.set(button);
    this._tapTimer = setTimeout(() => {
      this.tapped.set(null);
      if (button === 'edit') this.dashboard.setEditMode(true);
      else void this._router.navigate(['/help']);
    }, TAP_LIGHT_MS);
  }

  ngOnDestroy(): void {
    this._drag.isDragging.set(false); // gridstack sends no dragstop when the page is left during a move
    clearTimeout(this._justChosenTimer);
    clearTimeout(this._tapTimer);
  }
}
