import { AfterViewInit, Component, DestroyRef, inject, OnDestroy, viewChild, computed, effect, untracked, signal } from '@angular/core';
import { GestureDirective } from '../../directives/gesture.directive';
import { GridstackComponent, NgGridStackNode, NgGridStackWidget, NgGridStackOptions, elementCB, GridItemCompHTMLElement, nodesCB } from 'gridstack/dist/angular';
import { GridItemHTMLElement, GridStack, GridStackNode, GridStackOptions } from 'gridstack';
import { DashboardService, widgetOperation } from '../../services/dashboard.service';
import { DashboardScrollerComponent } from "../dashboard-scroller/dashboard-scroller.component";
import { UUID } from '../../utils/uuid.util';
import { ToastService } from '../../services/toast.service';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { DialogService } from '../../services/dialog.service';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { fromEvent } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { uiEventService } from '../../services/uiEvent.service';
import { WidgetDescription } from '../../services/widget.service';
import cloneDeep from 'lodash-es/cloneDeep';
import { Router } from '@angular/router';
import { WidgetDatasetOrchestratorService } from '../../services/widget-dataset-orchestrator.service';
import { WidgetHost2Component } from '../widget-host2/widget-host2.component';
import { GroupWidgetComponent } from '../group-widget/group-widget.component';
import { DashboardClipboardBottomSheetComponent } from '../dashboard-clipboard-bottom-sheet/dashboard-clipboard-bottom-sheet.component';
import { adoptWidgetView, findGridItem, findGroups, findNearestFreePlace, GroupGridEngine, syncGroupCellHeight } from '../../utils/gridstack.util';
import { PluginConfigClientService } from '../../services/plugin-config-client.service';

interface PressGestureDetail { x?: number; y?: number; center?: { x: number; y: number }; }

@Component({
  selector: 'dashboard',
  imports: [GridstackComponent, DashboardScrollerComponent, MatIconModule, MatButtonModule, GestureDirective],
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
  private readonly _destroyRef = inject(DestroyRef);
  private readonly _uiEvent = inject(uiEventService);
  private readonly datasetLifecycle = inject(WidgetDatasetOrchestratorService);
  private readonly _pluginConfig = inject(PluginConfigClientService);
  protected readonly _router = inject(Router);
  protected isDashboardStatic = computed(() => this.dashboard.isDashboardStatic());
  protected readonly dashboardStaticView = computed(() => this.dashboard.isDashboardStatic());
  protected readonly gridIsEmpty = signal<boolean>(true);
  private readonly _gridstack = viewChild.required<GridstackComponent>('grid');
  private _previousIsStaticState = true;


  private subGridOptions: GridStackOptions = {
    cellHeight: 'initial', // the styles give a group the cells of the dashboard
    column: 'auto', // as many as the group covers; GroupWidgetComponent does the same for the rows
    layout: 'none', // widgets keep their place and size when the group is resized
    engineClass: GroupGridEngine,
    acceptWidgets: true,
    subGridDynamic: false,
    class: 'group-container'
  };

  protected readonly gridOptions = signal<NgGridStackOptions>({
    column: 24,
    row: 24,
    cellHeight: 'fill', // the 24 rows always share the full height
    margin: 4,
    mode: 'float',
    resizable: { handles: 'all' },
    acceptWidgets: true,
    subGridDynamic: false,
    subGridOpts: this.subGridOptions,
    children: []
  });
  private _boundHandleKeyDown = this.handleKeyDown.bind(this);
  /** The clipboard menu or the Add Widget dialog is open. */
  private _addMenuOpen = false;
  /** Groups without enough room for the widget being moved. */
  private _refusingGroups: GridStackNode[] = [];

  constructor() {
    // Before gridstack ends the move: it listens on the document. For a touch, it sends a mouseup too, only for
    // the finger that moves the widget.
    fromEvent(window, 'mouseup', { capture: true })
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.returnRefusedWidget());

    GridstackComponent.registerComponents([
      WidgetHost2Component,
      GroupWidgetComponent
    ]);

    effect(() => {
      const isStatic = this.dashboard.isDashboardStatic();

      untracked(() => {
        if (this._previousIsStaticState !== isStatic) {
          this._previousIsStaticState = isStatic;
          try {
            const gridCmp = this._gridstack();
            gridCmp.grid?.setStatic(isStatic);
          } catch { /* ignore if grid not ready */ }
        }
      });
    });

    effect(() => {
      const activeIdx = this.dashboard.activeDashboard();

      untracked(() => {
        if (activeIdx !== null && activeIdx !== undefined) {
          this.loadDashboard(activeIdx);
        }
      });
    });
  }

  ngAfterViewInit(): void {
    this._gridstack().grid?.setStatic(this._previousIsStaticState);
    this.syncGridEmptyState();
    this._uiEvent.addHotkeyListener(
      this._boundHandleKeyDown,
      { ctrlKey: true, keys: ['arrowdown', 'arrowup'] } // Filter for arrow keys with Ctrl
    );

    this.dashboard.widgetAction$.pipe(takeUntilDestroyed(this._destroyRef)).subscribe((action: widgetOperation | null) => {
      if (action) {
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
      }
    });
  }

  private handleKeyDown(key: string): void {
    if (key === 'arrowdown') {
      this.previousDashboard();
    } else if (key === 'arrowup') {
      this.nextDashboard();
    }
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
    this._uiEvent.isDragging.set(true);
  }

  protected onDragStart({ el }: elementCB): void {
    this.onInteractionStart();
    if (el.gridstackNode?.subGrid) return; // a moved group pushes the others, as widgets do between them
    this._refusingGroups = this.getGroups().filter(group =>
      group.el && !el.contains(group.el) && !group.locked && !this.getGroup(group.el)?.canTake(el.gridstackNode));
    // A widget pushes the others away from where it goes. It must not do that to a group it is dropped on.
    this._refusingGroups.forEach(group => { group.locked = true; });
  }

  private getGroups(): GridStackNode[] {
    const grid = this._gridstack().grid;
    return grid ? findGroups(grid) : [];
  }

  /** Puts a widget back where it was when it is released over a group that has no room for it. */
  private returnRefusedWidget(): void {
    if (!this._refusingGroups.length) return;
    const dragged = document.querySelector('.ui-draggable-dragging');
    if (!dragged) return;
    const { left, top, width, height } = dragged.getBoundingClientRect();
    const x = left + width / 2;
    const y = top + height / 2;
    // Of a group and the groups inside it, the innermost one under the widget decides.
    const target = this.getGroups().filter(({ el }) => {
      if (!el || dragged.contains(el)) return false;
      const group = el.getBoundingClientRect();
      return x >= group.left && x <= group.right && y >= group.top && y <= group.bottom;
    }).at(-1);
    const isRefused = !!target && this._refusingGroups.includes(target);
    // Escape is gridstack's way to cancel a move: it has no method for it.
    if (isRefused) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  }

  protected onResizeStart({ el }: elementCB): void {
    this.onInteractionStart();
    this.getGroup(el)?.startResize();
  }

  protected onResize({ el }: elementCB): void {
    this.getGroup(el)?.fitGridToGroup();
  }

  protected onResizeStop({ el }: elementCB): void {
    this.getGroup(el)?.stopResize();
    this.onInteractionStop();
  }

  private getGroup(item: GridItemHTMLElement): GroupWidgetComponent | undefined {
    const widget = (item as GridItemCompHTMLElement)._gridItemComp?.childWidget;
    return widget instanceof GroupWidgetComponent ? widget : undefined;
  }

  protected onInteractionStop(): void {
    this._refusingGroups.forEach(group => { delete group.locked; });
    this._refusingGroups = [];
    // Clear the flag once any pending pointerup has been processed.
    setTimeout(() => this._uiEvent.isDragging.set(false), 0);
  }

  /** Gridstack sends no dragstop when a widget is dropped in another grid (in or out of a group). */
  protected onPointerRelease(): void {
    if (this._uiEvent.isDragging()) this.onInteractionStop();
  }

  /** Also called for the widgets of a group: gridstack sends all events to the dashboard's grid. */
  protected onGridItemsAdded({ nodes }: nodesCB): void {
    nodes.forEach(adoptWidgetView);
    this.syncGridEmptyState();
  }

  protected onGridItemsChanged(): void {
    this.syncGridEmptyState();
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
    const serializedData = gridCmp.grid.save(false, false) as NgGridStackWidget[] || null;
    const immutableConfiguration = cloneDeep(serializedData);
    const activeDashboard = this.dashboard.activeDashboard();
    if (activeDashboard !== null && activeDashboard !== undefined) {
      this.dashboard.updateConfiguration(activeDashboard, immutableConfiguration);
    }
  }

  protected saveLayoutChanges(): void {
    this.dashboard.setStaticDashboard(true);
    this.saveDashboard();
    this.dashboard.notifyLayoutEditSaved();
  }

  protected cancelLayoutChanges(): void {
    const activeDashboard = this.dashboard.activeDashboard();
    if (activeDashboard !== null && activeDashboard !== undefined) {
      this.loadDashboard(activeDashboard);
    }
    this.dashboard.setStaticDashboard(true);
    this.dashboard.notifyLayoutEditCanceled();
  }

  protected addNewWidget(e: Event | CustomEvent): void {
    if (!this.dashboard.isDashboardStatic() && (e as CustomEvent).detail !== undefined) {
      const detail = ((e as CustomEvent).detail || {}) as PressGestureDetail;
      const inputX = detail.center?.x ?? detail.x ?? 0;
      const inputY = detail.center?.y ?? detail.y ?? 0;
      const gridCmp = this._gridstack();
      const grid = gridCmp.grid;
      if (!grid) return;
      if (this._addMenuOpen) return; // double-open from duplicate press or bubbling
      const { x, y } = grid.getCellFromPixel({ left: inputX, top: inputY });
      if (this.dashboard.widgetClipboard()) {
        this.openClipboardBottomSheet(grid, x, y);
      } else {
        this.openAddWidgetDialog(grid, x, y);
      }
    }
  }

  /** Adds a new widget, or pastes the copied one, where the user pressed in a group. */
  private fillGroup(group: GridItemHTMLElement, operation: 'add' | 'paste', point: { x: number; y: number }): void {
    const grid = group.gridstackNode?.subGrid;
    if (!grid || !this.isStillEditable(grid)) return;
    const { x, y } = grid.getCellFromPixel({ left: point.x, top: point.y }, true);
    if (operation === 'paste') {
      this.pasteCopiedWidget(grid, x, y);
    } else {
      this.openAddWidgetDialog(grid, x, y);
    }
  }

  private openClipboardBottomSheet(grid: GridStack, x: number, y: number): void {
    this._addMenuOpen = true;
    const sheetRef = this._bottomSheet.open(DashboardClipboardBottomSheetComponent);
    sheetRef.afterDismissed().subscribe(action => {
      this._addMenuOpen = false;
      switch (action) {
        case 'paste':
          if (this.isStillEditable(grid)) this.pasteCopiedWidget(grid, x, y);
          break;
        case 'clear':
          this.dashboard.clearWidgetClipboard();
          break;
        case 'add':
          if (this.isStillEditable(grid)) this.openAddWidgetDialog(grid, x, y);
          break;
        default:
          break;
      }
    });
  }

  private openAddWidgetDialog(grid: GridStack, x: number, y: number): void {
    this._addMenuOpen = true;

    this._dialog.openFrameDialog({
      title: 'Add Widget',
      component: 'select-widget',
    }, true)
    .pipe(finalize(() => { this._addMenuOpen = false; }))
    .subscribe(async data => {
      if (!data || typeof data !== 'object') return; // clicked cancel or invalid data
      const widget = data as WidgetDescription;
      await this.tryAddWidgetWithDependencyChecks(grid, widget, x, y);
    });
  }

  private async tryAddWidgetWithDependencyChecks(grid: GridStack, widget: WidgetDescription, x: number, y: number): Promise<void> {
    const disabledRequiredPlugins = await this.getDisabledRequiredPlugins(widget.requiredPlugins ?? []);
    if (disabledRequiredPlugins.length > 0) {
      this.promptEnableRequiredPlugins(grid, widget, x, y, disabledRequiredPlugins);
      return;
    }

    const anyOfState = await this.getAnyOfPluginActivationState(widget.anyOfPlugins ?? []);
    const hasAnyOfPluginsInstalled = anyOfState.installed.length > 0;
    const hasAnyOfPluginsEnabled = anyOfState.enabled.length > 0;

    if (hasAnyOfPluginsInstalled && !hasAnyOfPluginsEnabled) {
      this.notifyAnyOfPluginsRequireManualActivation(widget, anyOfState.installed);
      return;
    }

    // The checks can wait for the user: meanwhile, the edit can end and the group can be deleted.
    if (!this.isStillEditable(grid)) return;
    this.addWidgetToGrid(grid, widget, x, y);
  }

  /** Tells the user when a place they chose is gone. A grid that gridstack has destroyed has no engine. */
  private isStillEditable(grid: GridStack): boolean {
    if (grid.engine && !this.dashboard.isDashboardStatic()) return true;
    this.toast.show('The widget was not added: its place is no longer there. Add it again in edit mode.', 0, false, 'warn');
    return false;
  }

  private async getDisabledRequiredPlugins(requiredPlugins: string[]): Promise<string[]> {
    if (!requiredPlugins?.length) {
      return [];
    }

    const uniqueRequiredPlugins = [...new Set(requiredPlugins)];
    const statusList = await Promise.all(
      uniqueRequiredPlugins.map(async pluginId => {
        const result = await this._pluginConfig.getPlugin(pluginId);
        return {
          pluginId,
          enabled: result.ok && result.data.state.enabled
        };
      })
    );

    return statusList
      .filter(pluginStatus => !pluginStatus.enabled)
      .map(pluginStatus => pluginStatus.pluginId);
  }

  private async getAnyOfPluginActivationState(anyOfPlugins: string[]): Promise<{ installed: string[]; enabled: string[] }> {
    if (!anyOfPlugins?.length) {
      return { installed: [], enabled: [] };
    }

    const uniqueAnyOfPlugins = [...new Set(anyOfPlugins)];
    const statusList = await Promise.all(
      uniqueAnyOfPlugins.map(async pluginId => {
        const result = await this._pluginConfig.getPlugin(pluginId);
        return {
          pluginId,
          installed: result.ok,
          enabled: result.ok && result.data.state.enabled
        };
      })
    );

    return {
      installed: statusList.filter(pluginStatus => pluginStatus.installed).map(pluginStatus => pluginStatus.pluginId),
      enabled: statusList.filter(pluginStatus => pluginStatus.enabled).map(pluginStatus => pluginStatus.pluginId)
    };
  }

  private notifyAnyOfPluginsRequireManualActivation(widget: WidgetDescription, installedAnyOfPlugins: string[]): void {
    const pluginLabel = installedAnyOfPlugins.join(', ');
    this.toast.show(
      `Cannot add "${widget.name}" yet. Any-of plugin${installedAnyOfPlugins.length > 1 ? 's are' : ' is'} installed (${pluginLabel}) but none ${installedAnyOfPlugins.length > 1 ? 'are' : 'is'} active. Please manually activate and configure one or all in Signal K Plugin Config, then come back and add the widget.`,
      0,
      false,
      'warn'
    );
  }

  private promptEnableRequiredPlugins(grid: GridStack, widget: WidgetDescription, x: number, y: number, disabledRequiredPlugins: string[]): void {
    const pluginLabel = disabledRequiredPlugins.join(', ');
    const actionLabel = 'Enable';
    const toastRef = this.toast.show(
      `Cannot add "${widget.name}" widget until required plugin${disabledRequiredPlugins.length > 1 ? 's are' : ' is'} enabled: ${pluginLabel}.`,
      0,
      false,
      'warn',
      actionLabel
    );

    toastRef.onAction()
      .pipe(takeUntilDestroyed(this._destroyRef))
      .subscribe(() => {
        void this.enableRequiredPluginsAndAddWidget(grid, widget, x, y, disabledRequiredPlugins);
      });
  }

  private async enableRequiredPluginsAndAddWidget(grid: GridStack, widget: WidgetDescription, x: number, y: number, pluginIds: string[]): Promise<void> {
    const uniquePluginIds = [...new Set(pluginIds)];
    const enableResults = await Promise.all(
      uniquePluginIds.map(async pluginId => ({
        pluginId,
        result: await this._pluginConfig.setPluginEnabled(pluginId, true)
      }))
    );

    const failedPlugins = enableResults
      .filter(entry => !entry.result.ok)
      .map(entry => entry.pluginId);

    if (failedPlugins.length > 0) {
      this.toast.show(
        `Failed to enable required plugin${failedPlugins.length > 1 ? 's' : ''}: ${failedPlugins.join(', ')}.`,
        0,
        false,
        'error'
      );
      return;
    }

    this.toast.show(
      `Enabled required plugin${uniquePluginIds.length > 1 ? 's' : ''}: ${uniquePluginIds.join(', ')}.`,
      3000,
      true,
      'success'
    );

    await this.tryAddWidgetWithDependencyChecks(grid, widget, x, y);
  }

  private addWidgetToGrid(grid: GridStack, widget: WidgetDescription, x: number, y: number): void {
    const minW = Number(widget.minWidth ?? 1);
    const minH = Number(widget.minHeight ?? 2);
    const place = this.findBestWidgetPlace(grid, x, y, minW, minH, Number(widget.defaultWidth ?? minW), Number(widget.defaultHeight ?? minH));
    if (!place) {
      this.toast.show(`Not enough free space to add "${widget.name}" widget at the selected location. Please reorganize the dashboard to free up space or try a larger empty area.`, 0, false, 'error');
      return;
    }

    const ID = UUID.create();
    const isGroup = widget.selector === 'group-widget';
    const newWidget: NgGridStackWidget = {
      ...place,
      minW: widget.minWidth,
      minH: widget.minHeight,
      id: ID,
      component: isGroup ? 'group-widget' : 'widget-host2',
      props: {
        widgetProperties: {
          type: widget.selector,
          uuid: ID,
          autoOpenOptionsOnCreate: true,
          ...(isGroup && { config: { displayName: 'Group', color: 'contrast' } })
        }
      },
      ...(isGroup && { subGridOpts: { children: [] } })
    };
    grid.addWidget(newWidget);
  }

  /**
   * Finds the biggest place for a widget that covers the cell (x, y), from its minimum to its maximum size.
   * The widget starts at that cell if it can, else further up or left: gridstack would push others.
   * Prefers larger area, then height, then width.
   */
  private findBestWidgetPlace(grid: GridStack, x: number, y: number, minW: number, minH: number, maxW: number, maxH: number): { x: number; y: number; w: number; h: number } | null {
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

        const place = findNearestFreePlace(grid, { x, y }, { w, h }, true);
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
      grid.addWidget(newItem);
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
    grid.addWidget({ ...newItem, ...place });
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
    const place = grid.parentGridNode ? 'in the container' : 'on the dashboard';
    this.toast.show(`Insufficient space ${place}. Please reorganize to free up space.`, 0, false, 'error');
  }

  private deleteWidget(item: GridItemHTMLElement): void {
    const ngNode = item.gridstackNode as NgGridStackNode;
    // Read the group's children before removal: gridstack tears the sub-grid down with it.
    const removedNode: NgGridStackWidget | null = ngNode?.id
      ? { id: ngNode.id, subGridOpts: { children: this.getGroupChildren(ngNode) } }
      : null;

    this.getGridOf(item)?.removeWidget(item);

    if (removedNode) {
      // Dashboards duplicated before nested widgets got new UUIDs can share them: keep those datasets.
      const otherDashboardsWidgets = this.dashboard.dashboards()
        .filter((_, index) => index !== this.dashboard.activeDashboard())
        .flatMap(dashboard => dashboard.configuration ?? []);
      this.datasetLifecycle.removeOwnedDatasetsForNodes([removedNode], otherDashboardsWidgets, true);
    }
  }

  private getGroupChildren(node: NgGridStackNode): NgGridStackWidget[] {
    if (node.subGrid) {
      return node.subGrid.save(false, false) as NgGridStackWidget[];
    }
    return (node.subGridOpts?.children ?? []) as NgGridStackWidget[];
  }

  protected nextDashboard(): void {
    if (this.dashboard.isDashboardStatic()) {
      this.dashboard.navigateToNextDashboard();
    }
  }

  protected previousDashboard(): void {
    if (this.dashboard.isDashboardStatic()) {
      this.dashboard.navigateToPreviousDashboard();
    }
  }

  protected editDashboard(): void {
    this.dashboard.setStaticDashboard(false);
  }

  protected navigateToHelp(): void {
    this._router.navigate(['/help']);
  }

  ngOnDestroy(): void {
    this._uiEvent.removeHotkeyListener(this._boundHandleKeyDown);
  }
}
