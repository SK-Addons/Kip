import { afterNextRender, Component, ElementRef, inject, input, OnInit } from '@angular/core';
import { WidgetTitleComponent } from '../widget-title/widget-title.component';
import { DashboardService } from '../../services/dashboard.service';
import { GestureDirective, WIDGET_EDIT_LONG_PRESS_MS } from "../../directives/gesture.directive";
import { IWidget, IWidgetSvcConfig } from '../../interfaces/widgets-interface';
import { WidgetRuntimeDirective } from '../../directives/widget-runtime.directive';
import { ToastService } from '../../services/toast.service';
import { WidgetEditService } from '../../services/widget-edit.service';
import { cloneDeep } from 'lodash-es';
import type { GridItemHTMLElement, GridStack, GridStackNode } from 'gridstack';
import { BaseWidget, NgCompInputs, NgGridStackNode, NgGridStackWidget } from 'gridstack/dist/angular';
import type { GroupGridEngine } from '../../utils/gridstack.util';

/** Where a widget is in the group's grid: the cell of its top left corner. */
interface Cell { x: number; y: number }

/**
 * Keeps the touch of a widget in the group from also reaching the group. Gridstack would start a
 * delayed drag for both, but can only cancel one: after a short touch, nothing could be moved.
 */
function keepTouchFromGroup(event: TouchEvent): void {
  const subGridEl = event.currentTarget as HTMLElement;
  const touchedItem = (event.target as Element).closest('.grid-stack-item');
  if (touchedItem && subGridEl.contains(touchedItem)) event.stopPropagation();
}

@Component({
  selector: 'group-widget',
  imports: [WidgetTitleComponent, GestureDirective],
  templateUrl: './group-widget.component.html',
  styleUrl: './group-widget.component.scss',
  hostDirectives: [
    { directive: WidgetRuntimeDirective }
  ],
  host: {
    '[class.has-title]': 'hasTitle(runtime.options())'
  }
})
/**
 * A raised surface that holds other widgets in a grid of its own. That grid has exactly the cells of the
 * dashboard that the group covers, less the first row when the group has a title. It never grows: a
 * widget that does not fit is refused, and the dashboard sends it back where it was.
 */
export class GroupWidgetComponent extends BaseWidget implements OnInit {
  /** Set by gridstack from the widget's saved `props`. */
  protected readonly widgetProperties = input.required<IWidget>();
  protected readonly longPressMs = WIDGET_EDIT_LONG_PRESS_MS;
  protected readonly dashboard = inject(DashboardService);
  private readonly _host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly _widgetEdit = inject(WidgetEditService);
  private readonly _toast = inject(ToastService);
  protected readonly runtime = inject(WidgetRuntimeDirective);

  public static readonly DEFAULT_CONFIG: IWidgetSvcConfig = {
    displayName: 'Gauge Label',
    showLabel: true,
    centerLabel: false,
    color: 'contrast'
  };
  /** While the group is resized: its own smallest size, and its place at the start. */
  private _resize: (Pick<NgGridStackNode, 'minW' | 'minH'> & { x: number; y: number; cells: Map<GridStackNode, Cell> | null }) | null = null;

  constructor() {
    super();

    afterNextRender(() => {
      const subGrid = this.node?.subGrid;
      subGrid?.updateOptions({ acceptWidgets: item => this.canTake((item as GridItemHTMLElement).gridstackNode) });
      this.fitGridToGroup();
      subGrid?.el.addEventListener('touchstart', keepTouchFromGroup, { passive: true });
    });
  }

  private get node(): NgGridStackNode | undefined {
    return this._host.nativeElement.closest<GridItemHTMLElement>('.grid-stack-item')?.gridstackNode;
  }

  protected hasTitle(config: IWidgetSvcConfig | undefined): boolean {
    return config?.showLabel !== false && !!config?.displayName?.trim();
  }

  /**
   * Tells if a widget can be in the group at its size: it is already there, or there is enough free room.
   * Gridstack alone would make a wide widget narrower.
   * @param widget The widget's node, wherever it is now.
   * @returns `true` when the group can hold the widget without changing its size.
   * @example
   * const refuses = !group.canTake(item.gridstackNode);
   */
  public canTake(widget: GridStackNode | undefined): boolean {
    const subGrid = this.node?.subGrid;
    if (!widget || !subGrid) return false;
    if (widget.grid === subGrid) return true;
    const { w = 1, h = 1 } = widget;
    return w <= subGrid.getColumn() && subGrid.willItFit({ w, h });
  }

  /**
   * Gives the group's grid the cells that the group covers, less the title's row. Gridstack does the columns
   * itself, except when the Escape key cancels a resize.
   */
  public fitGridToGroup(): void {
    const node = this.node;
    const subGrid = node?.subGrid;
    if (!node?.h || !node.w || !subGrid) return;
    if (subGrid.getColumn() !== node.w) subGrid.column(node.w, 'none');
    const row = Math.max(1, node.h - this.titleRows);
    if (subGrid.opts.maxRow !== row) subGrid.updateOptions({ row });
  }

  /**
   * Keeps a resize from making the group smaller than the room its widgets take.
   * @param fromTopLeft `true` when the top left corner moves, `false` for the bottom right one.
   */
  public startResize(fromTopLeft: boolean): void {
    const node = this.node;
    const subGrid = node?.subGrid;
    if (!node || !subGrid) return;
    const { x = 0, y = 0, w = 1, h = 1, minW = 1, minH = 1 } = node;
    const widgets = subGrid.engine.nodes;
    const cells = new Map(widgets.map(widget => [widget, { x: widget.x ?? 0, y: widget.y ?? 0 }]));
    this._resize = { minW: node.minW, minH: node.minH, x, y, cells: fromTopLeft ? cells : null };
    if (fromTopLeft) {
      // The group can lose the empty columns and rows before its first widgets.
      node.minW = Math.max(minW, w - Math.min(w, ...widgets.map(widget => widget.x ?? 0)));
      node.minH = Math.max(minH, h - Math.min(h - this.titleRows, ...widgets.map(widget => widget.y ?? 0)));
    } else {
      node.minW = Math.max(minW, ...widgets.map(widget => (widget.x ?? 0) + (widget.w ?? 1)));
      node.minH = Math.max(minH, subGrid.engine.getRow() + this.titleRows);
    }
  }

  /**
   * Fits the group's grid to the size of the group during a resize. The cells count from the top left corner: when
   * that corner moves, the widgets get other cells, to stay where they are on the dashboard.
   */
  public followResize(): void {
    this.fitGridToGroup();
    const node = this.node;
    if (!node?.subGrid || !this._resize?.cells) return;
    const movedX = (node.x ?? 0) - this._resize.x;
    const movedY = (node.y ?? 0) - this._resize.y;
    (node.subGrid.engine as GroupGridEngine).placeAll(
      new Map([...this._resize.cells].map(([widget, { x, y }]) => [widget, { x: x - movedX, y: y - movedY }])));
  }

  /** Ends what `startResize()` began: gives the group its own smallest size back. */
  public stopResize(): void {
    this.followResize(); // when the Escape key cancels the resize, gridstack restores the group only
    if (this.node && this._resize) Object.assign(this.node, { minW: this._resize.minW, minH: this._resize.minH });
    this._resize = null;
  }

  private get titleRows(): number {
    return this.hasTitle(this.runtime.options()) ? 1 : 0;
  }

  /** Also called when a canceled edit puts back the saved size and title, before the saved widgets. */
  public override deserialize(widget: NgGridStackWidget): void {
    super.deserialize(widget);
    if (!this.runtime.options()) return; // first call, before ngOnInit
    this.runtime.initialize(GroupWidgetComponent.DEFAULT_CONFIG, cloneDeep(this.widgetProperties().config));
    this.syncConfigToWidget();
    this.fitGridToGroup();
  }

  /**
   * A group without a title can use all its rows: a new title then needs the last or the first one back.
   * With the last one, the widgets keep their cells: to hide the title and show it again changes nothing.
   */
  private makeRoomForTitle(config: IWidgetSvcConfig): boolean {
    const node = this.node;
    const subGrid = node?.subGrid;
    if (!node?.h || !subGrid || !this.hasTitle(config) || this.titleRows) return true;
    if (subGrid.engine.getRow() < node.h) return true;
    if (subGrid.engine.nodes.every(({ y = 0 }) => y > 0)) {
      this.moveWidgetsUp(subGrid);
      return true;
    }
    this._toast.show('The label needs the first or the last row of the container to be free. Make the container larger or move its widgets, then show the label.', 5000, false, 'error');
    return false;
  }

  /** Moves all the widgets one row up, the highest first: each one then goes to a free place. */
  private moveWidgetsUp(subGrid: GridStack): void {
    const widgets = [...subGrid.engine.nodes].sort((a, b) => (a.y ?? 0) - (b.y ?? 0));
    subGrid.batchUpdate();
    widgets.forEach(({ el, y = 0 }) => { if (el) subGrid.update(el, { y: y - 1 }); });
    subGrid.batchUpdate(false);
  }

  /** Copies the runtime config to the widget's props, which Duplicate and Copy read. */
  private syncConfigToWidget(): void {
    const merged = this.runtime.options();
    if (merged) this.widgetProperties().config = merged;
  }

  ngOnInit(): void {
    const shouldAutoOpenOptions = this.widgetProperties().autoOpenOptionsOnCreate === true;
    if (shouldAutoOpenOptions) {
      delete this.widgetProperties().autoOpenOptionsOnCreate;
    }

    // Resolve default and user configuration
    this.runtime?.initialize?.(GroupWidgetComponent.DEFAULT_CONFIG, this.widgetProperties().config);

    if (shouldAutoOpenOptions) {
      queueMicrotask(() => this.openOptions());
    }
  }

  /**
   * Gridstack persistence hook. Ensures we always write the merged runtime options
   * (default + user) so external dashboard storage stays in sync.
   * @returns Gridstack props containing updated `widgetProperties`.
   */
  public override serialize(): NgCompInputs {
    this.syncConfigToWidget();
    return { widgetProperties: this.widgetProperties() } as NgCompInputs;
  }

  /**
   * Opens the group's options in edit mode, and applies them when the user saves.
   * @param event The gesture, kept from also reaching the dashboard.
   */
  public openOptions(event?: Event): void {
    event?.stopPropagation();
    this._widgetEdit.openOptions(this.runtime.options(), saved => {
      this.runtime.setRuntimeConfig(this.makeRoomForTitle(saved) ? saved : { ...saved, showLabel: false });
      this.syncConfigToWidget();
      this.fitGridToGroup();
    }, 'Container Options');
  }

  /**
   * Opens the menu of an empty area: adds or pastes a widget there, or acts on the group itself.
   * @param e Press event, with the place of the press.
   */
  protected openEmptyAreaMenu(e: CustomEvent<{ x: number; y: number }>): void {
    e.stopPropagation();
    const { x, y } = e.detail;
    this._widgetEdit.openMenu(this._host.nativeElement, this.widgetProperties().uuid, { x, y });
  }

  /**
   * Opens the group's own menu in edit mode.
   * @param event The gesture, kept from also reaching the dashboard.
   */
  public openMenu(event: Event): void {
    event.stopPropagation();
    this._widgetEdit.openMenu(this._host.nativeElement, this.widgetProperties().uuid);
  }
}
