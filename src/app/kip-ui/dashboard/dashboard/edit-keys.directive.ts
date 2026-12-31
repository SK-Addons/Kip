import { afterNextRender, Directive, effect, inject, Injector, input, output, untracked } from '@angular/core';
import { GridstackComponent, type NgGridStackWidget } from 'gridstack/dist/angular';
import type { GridItemHTMLElement } from 'gridstack';
import { DragStateService } from '../../../core/dashboard/drag-state.service';
import { itemsInOrder } from '../../../core/dashboard/gridstack.util';
import { InputInUseService } from '../../../core/input/input-in-use.service';
import type { IWidget } from '../../../core/interfaces/widgets-interface';
import { WidgetService } from '../../../core/widget/widget.service';

/** One step of an arrow, in cells. */
export interface IArrowStep {
  item: GridItemHTMLElement;
  dx: number;
  dy: number;
  /** With Shift: the size changes, not the place. */
  resize: boolean;
}

const ARROWS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]
};

/**
 * The keyboard on the widgets and groups of a dashboard in edit mode. The first one takes the focus when the edit
 * starts, but not after a touch. Tab goes from one to the next as they are read on the screen, then to what comes after
 * the grid. Enter asks for the options, Space for the menu, an arrow for a move, and Shift with an arrow for a resize.
 *
 * Only one of them is a Tab stop at a time: gridstack keeps them in the order they were added, not in the order of
 * their places.
 *
 * @example
 * <gridstack [kipEditKeys]="dashboard.isEditMode()" (optionsKey)="openOptions($event)" (menuKey)="openMenu($event)" (arrowKey)="step($event)" />
 */
@Directive({
  selector: '[kipEditKeys]',
  host: {
    '(keydown)': 'onKey($event)',
    '(mousedown)': 'onPress($event)',
    '(focusin)': 'onFocus($event)'
  }
})
export class EditKeysDirective {
  /** The dashboard is being edited. */
  public readonly kipEditKeys = input(false);
  public readonly optionsKey = output<GridItemHTMLElement>();
  public readonly menuKey = output<GridItemHTMLElement>();
  public readonly arrowKey = output<IArrowStep>();

  private readonly gridstack = inject(GridstackComponent);
  private readonly widgets = inject(WidgetService);
  private readonly input = inject(InputInUseService);
  private readonly drag = inject(DragStateService);
  private readonly injector = inject(Injector);
  /** The Tab stop: the item that has the focus, or had it last. */
  private stop: GridItemHTMLElement | undefined;

  constructor() {
    effect(() => {
      const editing = this.kipEditKeys();
      // Once the widgets of the dashboard are there: the edit can start while they load.
      untracked(() => afterNextRender(() => {
        if (editing) this.start();
        else this.end();
      }, { injector: this.injector }));
    });
  }

  /** The item that has the focus, or had it last in this edit; undefined without one. */
  public get current(): GridItemHTMLElement | undefined {
    return this.stop?.isConnected ? this.stop : undefined;
  }

  /** Prepares the items again after some were added or removed. */
  public refresh(): void {
    if (!this.kipEditKeys()) return;
    const items = this.items();
    if (!this.stop || !items.includes(this.stop)) this.stop = items[0];
    items.forEach(item => {
      item.tabIndex = item === this.stop ? 0 : -1;
      item.setAttribute('role', 'group');
      item.setAttribute('aria-label', this.nameOf(item));
    });
  }

  /** Gives the focus to an item, but not after a touch. */
  public focus(item: GridItemHTMLElement | undefined): void {
    if (!item || !this.kipEditKeys() || this.input.isTouch()) return;
    this.stop = item;
    this.refresh();
    item.focus({ preventScroll: true });
  }

  /** The item that takes the focus when this one goes: the next, else the one before. What a group holds goes with it. */
  public heirOf(item: GridItemHTMLElement): GridItemHTMLElement | undefined {
    const items = this.items();
    const index = items.indexOf(item);
    return items.slice(index + 1).find(other => !item.contains(other)) ?? items[index - 1];
  }

  /** A click gives the keyboard to a widget: gridstack, which has just had the event, keeps the browser from doing it. */
  protected onPress({ target }: MouseEvent): void {
    this.focus((target as Element).closest<GridItemHTMLElement>('.grid-stack-item') ?? undefined);
  }

  protected onFocus({ target }: FocusEvent): void {
    if (!this.kipEditKeys() || !this.isItem(target) || target === this.stop) return;
    this.stop = target;
    this.refresh();
  }

  protected onKey(event: KeyboardEvent): void {
    const { key, target, shiftKey } = event;
    if (!this.kipEditKeys() || event.ctrlKey || event.altKey || event.metaKey || this.drag.isDragging() || !this.isItem(target)) return;
    if (key === 'Tab') {
      const items = this.items();
      const next = items[items.indexOf(target) + (shiftKey ? -1 : 1)];
      if (!next) return; // the browser leaves the grid
      event.preventDefault();
      this.focus(next);
      return;
    }
    const arrow = ARROWS[key];
    if (!arrow && key !== 'Enter' && key !== ' ') return;
    event.preventDefault();
    if (arrow) this.arrowKey.emit({ item: target, dx: arrow[0], dy: arrow[1], resize: shiftKey });
    else if (event.repeat) return;
    else if (key === 'Enter') this.optionsKey.emit(target);
    else this.menuKey.emit(target);
  }

  private start(): void {
    this.refresh();
    this.focus(this.stop);
  }

  private end(): void {
    this.stop = undefined;
    this.items().forEach(item => ['tabindex', 'role', 'aria-label'].forEach(name => item.removeAttribute(name)));
  }

  private items(): GridItemHTMLElement[] {
    const grid = this.gridstack.grid;
    return grid ? itemsInOrder(grid) : [];
  }

  private isItem(target: EventTarget | null): target is GridItemHTMLElement {
    return target instanceof HTMLElement && target.classList.contains('grid-stack-item');
  }

  /** What the screen readers call it: its title, else its type. */
  private nameOf(item: GridItemHTMLElement): string {
    const widget = (item.gridstackNode as NgGridStackWidget | undefined)?.props?.['widgetProperties'] as IWidget | undefined;
    const title = widget?.config?.title;
    return (typeof title === 'string' && title.trim()) || (widget && this.widgets.getDefinition(widget.type)?.name) || 'Widget';
  }
}
