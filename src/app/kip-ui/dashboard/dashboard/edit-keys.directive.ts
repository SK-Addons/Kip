import { afterNextRender, Directive, effect, ElementRef, inject, Injector, input, output, untracked } from '@angular/core';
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

/** On the item that takes the focus when the edit starts, until it loses it: its outline shows (`_grid-edit.scss`). */
const START_CLASS = 'kip-edit-start';

const ARROWS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]
};

/**
 * The keyboard on the widgets and groups of a dashboard in edit mode. The first one takes the focus when the edit
 * starts, but not after a touch, and shows it even after a click. Tab goes from one to the next as they are read on the
 * screen, then to what comes after the grid; it comes back to the first one, and Shift+Tab to the last one. Enter asks
 * for the options, Space for the menu, an arrow for a move, and Shift with an arrow for a resize.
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
    '(focusin)': 'onFocus($event)',
    '(focusout)': 'onBlur($event)',
    '(document:keydown.shift.tab)': 'backwards = true',
    '(document:keyup)': 'backwards = false',
    '(window:blur)': 'backwards = false'
  }
})
export class EditKeysDirective {
  /** The dashboard is being edited. */
  public readonly kipEditKeys = input(false);
  public readonly optionsKey = output<GridItemHTMLElement>();
  public readonly menuKey = output<GridItemHTMLElement>();
  public readonly arrowKey = output<IArrowStep>();

  private readonly gridstack = inject(GridstackComponent);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly widgets = inject(WidgetService);
  private readonly input = inject(InputInUseService);
  private readonly drag = inject(DragStateService);
  private readonly injector = inject(Injector);
  /** The item that has the focus, or had it last. It is the Tab stop while the focus is in the grid. */
  private stop: GridItemHTMLElement | undefined;
  /** Shift+Tab is down: a focus that comes from outside the grid comes from what is after it. */
  protected backwards = false;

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
    this.setTabStop(this.stop);
    items.forEach(item => {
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

  protected onFocus({ target, relatedTarget }: FocusEvent): void {
    if (!this.kipEditKeys() || !this.isItem(target)) return;
    if (this.backwards && this.isOutside(relatedTarget)) {
      this.backwards = false;
      this.focus(this.items().at(-1));
      return;
    }
    if (target === this.stop && target.tabIndex === 0) return;
    this.stop = target;
    this.refresh();
  }

  protected onBlur({ target, relatedTarget }: FocusEvent): void {
    if (!this.isItem(target)) return;
    target.classList.remove(START_CLASS);
    // Tab comes back to the first one, whatever it goes through before.
    if (this.isOutside(relatedTarget)) this.setTabStop(this.items()[0]);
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
    if (this.stop === document.activeElement) this.stop?.classList.add(START_CLASS);
  }

  private setTabStop(stop: GridItemHTMLElement | undefined): void {
    if (this.kipEditKeys()) this.items().forEach(item => item.tabIndex = item === stop ? 0 : -1);
  }

  private end(): void {
    this.stop = undefined;
    this.items().forEach(item => {
      item.classList.remove(START_CLASS);
      ['tabindex', 'role', 'aria-label'].forEach(name => item.removeAttribute(name));
    });
  }

  private items(): GridItemHTMLElement[] {
    const grid = this.gridstack.grid;
    return grid ? itemsInOrder(grid) : [];
  }

  private isOutside(target: EventTarget | null): boolean {
    return !(target instanceof Node && this.host.contains(target));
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
