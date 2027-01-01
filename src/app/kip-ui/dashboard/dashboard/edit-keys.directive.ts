import { afterNextRender, Directive, effect, ElementRef, inject, Injector, input, output, signal, untracked } from '@angular/core';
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

/** The item in use is another one, or none. */
export interface IItemInUseChange {
  item: GridItemHTMLElement | undefined;
  previous: GridItemHTMLElement | undefined;
}

/** On the item in use: its outline and its controls show (`_grid-edit.scss`). */
const IN_USE_CLASS = 'kip-in-use';

const ARROWS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]
};

/**
 * The widget or group in use on a dashboard in edit mode, and the keyboard on it. The first one takes the focus when the
 * edit starts, but not after a touch. What is pressed, to be moved, resized or opened, is the one in use from then on: its
 * outline and its controls show, one at a time, and stay when a menu or its options open. It has the focus too, but not
 * after a touch. A press beside them leaves none. Tab goes from one to the next as they are read on the
 * screen, then to what comes after the grid; it comes back to the first one, and Shift+Tab to the last one. Enter asks
 * for the options, Space for the menu, an arrow for a move, and Shift with an arrow for a resize.
 *
 * Only one of them is a Tab stop at a time: gridstack keeps them in the order they were added, not in the order of
 * their places.
 *
 * This is the one place that knows the item in use (`inUse`): the dashboard places its controls when it changes.
 *
 * @example
 * <gridstack [kipEditKeys]="dashboard.isEditMode()" (optionsKey)="openOptions($event)" (menuKey)="openMenu($event)" (arrowKey)="step($event)"
 *   (inUseChange)="showControls($event)" />
 */
@Directive({
  selector: '[kipEditKeys]',
  host: {
    '[class.kip-item-pressed]': 'pressed() && !!inUse()',
    '(keydown)': 'onKey($event)',
    '(pointerdown)': 'onPress($event)',
    '(mousedown)': 'onMouseDown($event)',
    '(focusin)': 'onFocus($event)',
    '(focusout)': 'onBlur($event)',
    '(document:keydown.shift.tab)': 'goBackwards(true)',
    '(document:keyup)': 'goBackwards(false)',
    '(window:blur)': 'goBackwards(false)'
  }
})
export class EditKeysDirective {
  /** The dashboard is being edited. */
  public readonly kipEditKeys = input(false);
  public readonly optionsKey = output<GridItemHTMLElement>();
  public readonly menuKey = output<GridItemHTMLElement>();
  public readonly arrowKey = output<IArrowStep>();
  /** Given at once, during the press: the controls are there before the second tap of a double tap. */
  public readonly inUseChange = output<IItemInUseChange>();

  private readonly gridstack = inject(GridstackComponent);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly widgets = inject(WidgetService);
  private readonly input = inject(InputInUseService);
  private readonly drag = inject(DragStateService);
  private readonly injector = inject(Injector);
  /** The item that has the focus, or had it last. It is the Tab stop while the focus is in the grid. */
  private stop: GridItemHTMLElement | undefined;
  private readonly _inUse = signal<GridItemHTMLElement | undefined>(undefined);
  /** The widget or group in use, whose outline and controls show; undefined without one. */
  public readonly inUse = this._inUse.asReadonly();
  /** It was pressed, not only reached with the keyboard. */
  protected readonly pressed = signal(false);
  /** Shift+Tab is down: a focus that comes from outside the grid comes from what is after it. */
  private backwards = false;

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
    this.setTabStop(this.stop, items);
    items.forEach(item => this.describe(item));
  }

  /** Gives the focus to an item, but not after a touch. */
  public focus(item: GridItemHTMLElement | undefined): void {
    if (!item || !this.kipEditKeys() || this.input.isTouch()) return;
    this.use(item);
    item.focus({ preventScroll: true });
  }

  /** Gives the focus back to the item in use if a move took it away: into a group, or out of one, it leaves the page a moment. */
  public giveBackFocus(item: GridItemHTMLElement): void {
    if (item === this.inUse() && document.activeElement === document.body) this.focus(item);
  }

  /** An item is deleted: it is not in use any more, nor is what it holds. */
  public forget(item: GridItemHTMLElement): void {
    const inUse = this.inUse();
    if (inUse && item.contains(inUse)) this.show(undefined);
  }

  /** The item that takes the focus when this one goes: the next, else the one before. What a group holds goes with it. */
  public heirOf(item: GridItemHTMLElement): GridItemHTMLElement | undefined {
    const items = this.items();
    const index = items.indexOf(item);
    return items.slice(index + 1).find(other => !item.contains(other)) ?? items[index - 1];
  }

  /** From the press, before gridstack: it keeps the mouse events of the corners that resize for itself. */
  protected onPress({ target, pointerType }: PointerEvent): void {
    if (!this.kipEditKeys()) return;
    const item = this.itemAt(target);
    if (item) this.use(item);
    else this.show(undefined);
    this.pressed.set(!!item);
    if (item && pointerType !== 'touch') item.focus({ preventScroll: true });
    // The keys would act on another one than the one shown.
    else if (document.activeElement !== item && this.isItem(document.activeElement)) document.activeElement.blur();
  }

  /** Gridstack, which has just had the event, takes the focus away from the widget it starts to move. */
  protected onMouseDown({ target }: MouseEvent): void {
    this.focus(this.itemAt(target));
  }

  protected onFocus({ target, relatedTarget }: FocusEvent): void {
    if (!this.kipEditKeys() || !this.isItem(target)) return;
    if (this.backwards && this.isOutside(relatedTarget)) {
      this.backwards = false;
      this.focus(this.items().at(-1));
      return;
    }
    this.use(target);
  }

  protected onBlur({ target, relatedTarget }: FocusEvent): void {
    if (!this.isItem(target)) return;
    // Tab comes back to the first one, whatever it goes through before.
    if (this.isOutside(relatedTarget)) this.setTabStop(this.items()[0]);
  }

  /** Returns nothing: Angular cancels an event whose listener gives false, and Space would press no button of the page. */
  protected goBackwards(backwards: boolean): void {
    this.backwards = backwards;
  }

  protected onKey(event: KeyboardEvent): void {
    const { key, target, shiftKey } = event;
    if (!this.kipEditKeys() || event.ctrlKey || event.altKey || event.metaKey || this.drag.isDragging() || !this.isItem(target)) return;
    if (key === 'Tab') {
      const items = this.items();
      const next = items[items.indexOf(target) + (shiftKey ? -1 : 1)];
      if (!next) { // the browser leaves the grid
        this.show(undefined);
        return;
      }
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

  /** Makes an item the one in use. */
  private use(item: GridItemHTMLElement): void {
    if (item !== this.stop || item.tabIndex !== 0) {
      this.stop = item;
      this.setTabStop(item);
      this.describe(item); // its title may have changed
    }
    this.show(item);
  }

  /** Shows one item only as the one in use, or none. */
  private show(item: GridItemHTMLElement | undefined): void {
    const previous = this.inUse();
    if (item === previous) return;
    previous?.classList.remove(IN_USE_CLASS);
    item?.classList.add(IN_USE_CLASS);
    this._inUse.set(item);
    this.pressed.set(false);
    this.inUseChange.emit({ item, previous });
  }

  private setTabStop(stop: GridItemHTMLElement | undefined, items = this.items()): void {
    if (this.kipEditKeys()) items.forEach(item => item.tabIndex = item === stop ? 0 : -1);
  }

  /** What the screen readers say of it. */
  private describe(item: GridItemHTMLElement): void {
    item.setAttribute('role', 'group');
    item.setAttribute('aria-label', this.nameOf(item));
  }

  private end(): void {
    this.stop = undefined;
    this.show(undefined);
    this.items().forEach(item => ['tabindex', 'role', 'aria-label'].forEach(name => item.removeAttribute(name)));
  }

  private items(): GridItemHTMLElement[] {
    const grid = this.gridstack.grid;
    return grid ? itemsInOrder(grid) : [];
  }

  private itemAt(target: EventTarget | null): GridItemHTMLElement | undefined {
    return (target instanceof Element && target.closest<GridItemHTMLElement>('.grid-stack-item')) || undefined;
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
