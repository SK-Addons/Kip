import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { GridstackComponent } from 'gridstack/dist/angular';
import type { GridItemHTMLElement, GridStack } from 'gridstack';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { DragStateService } from '../../../core/dashboard/drag-state.service';
import { InputInUseService } from '../../../core/input/input-in-use.service';
import { WidgetService } from '../../../core/widget/widget.service';
import { EditKeysDirective, type IArrowStep } from './edit-keys.directive';

@Component({
  imports: [GridstackComponent, EditKeysDirective],
  template: `
    <gridstack [kipEditKeys]="editing()" (optionsKey)="said('options', $event)" (menuKey)="said('menu', $event)" (arrowKey)="moved($event)" />
    <button id="save">Save</button>
  `
})
class TestDashboardComponent {
  readonly editing = signal(false);
  readonly said = vi.fn<(what: string, item: HTMLElement) => void>();
  readonly moved = vi.fn<(step: IArrowStep) => void>();
}

describe('EditKeysDirective', () => {
  let fixture: ComponentFixture<TestDashboardComponent>;
  let grid: HTMLElement;
  let keys: EditKeysDirective;
  let items: GridItemHTMLElement[];
  const touch = signal(false);

  /** A widget in the grid; `held` makes it a group with these widgets. */
  const add = (id: string, x: number, y: number, title = '', held?: GridItemHTMLElement[]): GridItemHTMLElement => {
    const item = document.createElement('div') as GridItemHTMLElement;
    item.id = id;
    item.className = 'grid-stack-item';
    item.append(...held ?? []);
    Object.assign(item, { gridstackNode: {
      x, y, props: { widgetProperties: { type: 'widget-numeric', config: { title } } },
      subGrid: held && { getGridItems: () => held } as unknown as GridStack
    } });
    return item;
  };
  const focused = () => document.activeElement?.id;
  const tabStops = () => Array.from(grid.querySelectorAll<HTMLElement>('[tabindex="0"]')).map(({ id }) => id);
  const press = (key: string, init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    document.activeElement!.dispatchEvent(event);
    return event;
  };
  const edit = (editing = true) => {
    fixture.componentInstance.editing.set(editing);
    TestBed.tick();
  };

  beforeEach(() => {
    touch.set(false);
    TestBed.configureTestingModule({ providers: [
      { provide: WidgetService, useValue: { getDefinition: () => ({ name: 'Numeric' }) } },
      { provide: InputInUseService, useValue: { isTouch: touch } }
    ] });
    fixture = TestBed.createComponent(TestDashboardComponent);
    document.body.append(fixture.nativeElement);
    const debug = fixture.debugElement.query(By.directive(GridstackComponent));
    grid = debug.nativeElement;
    keys = debug.injector.get(EditKeysDirective);
    // In the order they were added, which is not the one on the screen.
    items = [add('bottom', 0, 9), add('right', 6, 0, 'Depth'), add('group', 0, 0, 'Engines', [add('second', 0, 4), add('first', 0, 0)])];
    grid.append(...items);
    vi.spyOn((debug.componentInstance as GridstackComponent).grid as unknown as GridStack, 'getGridItems').mockImplementation(() => items);
    fixture.detectChanges();
  });
  afterEach(() => fixture.nativeElement.remove());

  it('gives the focus to the first widget when the edit starts, and does nothing with it', () => {
    expect(grid.querySelector('[tabindex]')).toBeNull();
    edit();
    expect(focused()).toBe('group');
    expect(fixture.componentInstance.said).not.toHaveBeenCalled();
  });

  it('gives no focus after a touch', () => {
    touch.set(true);
    edit();
    expect(document.activeElement).toBe(document.body);
  });

  it('goes with Tab from one to the next as they are on the screen, then out of the grid, and back with Shift', () => {
    edit();
    const order = [focused()];
    while (press('Tab').defaultPrevented) order.push(focused());
    expect(order).toEqual(['group', 'first', 'second', 'right', 'bottom']);
    // The browser goes on from the only Tab stop.
    expect(tabStops()).toEqual(['bottom']);
    press('Tab', { shiftKey: true });
    expect(focused()).toBe('right');
  });

  it('comes back from the buttons to the first one with Tab, to the last one with Shift+Tab', () => {
    edit();
    while (press('Tab').defaultPrevented);
    const save = fixture.nativeElement.querySelector('#save') as HTMLElement;
    save.focus();
    expect(tabStops()).toEqual(['group']);
    // As the browser does: from the button to the only Tab stop.
    items[2].focus();
    press('Tab');
    expect(focused()).toBe('first');

    save.focus();
    press('Tab', { shiftKey: true });
    items[2].focus();
    expect(focused()).toBe('bottom');
    expect(tabStops()).toEqual(['bottom']);

    // Once the key is up, a dialog that closes gives the focus back to its widget.
    save.focus();
    document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Tab' }));
    items[1].focus();
    expect(focused()).toBe('right');
    expect(tabStops()).toEqual(['right']);
  });

  describe('shows the one in use, alone', () => {
    const shown = () => Array.from(grid.querySelectorAll('.kip-in-use')).map(({ id }) => id);
    const pressOn = (target: Element, pointerType: string) =>
      target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType }));

    it('from the start of the edit, then the one that Tab reaches, and none once Tab leaves for the buttons', () => {
      edit();
      expect(shown()).toEqual(['group']);
      press('Tab');
      expect(shown()).toEqual(['first']);
      while (press('Tab').defaultPrevented);
      expect(shown()).toEqual([]);
    });

    it('takes the focus with the mouse as soon as a corner that resizes it is pressed, and keeps it', () => {
      edit();
      const corner = items[1].appendChild(document.createElement('span'));
      corner.addEventListener('mousedown', event => event.stopPropagation()); // as gridstack
      pressOn(corner, 'mouse');
      corner.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      expect(focused()).toBe('right');
      expect(shown()).toEqual(['right']);
    });

    it('with a finger too, without the focus, and still when a menu takes the focus', () => {
      touch.set(true);
      edit();
      expect(shown()).toEqual([]);
      pressOn(items[1], 'touch');
      expect(document.activeElement).toBe(document.body);
      (fixture.nativeElement.querySelector('#save') as HTMLElement).focus();
      expect(shown()).toEqual(['right']);
      expect(keys.current).toBe(items[1]);
    });

    it('with the focus back after a drop in another grid took it, but never taken from what has it now', () => {
      edit();
      pressOn(items[1], 'mouse');
      items[1].blur();
      keys.giveBackFocus(items[1]);
      expect(focused()).toBe('right');

      press('Tab');
      keys.giveBackFocus(items[1]);
      expect(focused()).toBe('bottom');
      (fixture.nativeElement.querySelector('#save') as HTMLElement).focus();
      keys.giveBackFocus(items[0]);
      expect(focused()).toBe('save');
    });

    it('says each change once, with the one before', () => {
      const changes: unknown[] = [];
      keys.inUseChange.subscribe(({ item, previous }) => changes.push([previous?.id, item?.id]));
      edit();
      pressOn(items[1], 'mouse');
      pressOn(items[1], 'mouse');
      press('Tab');
      pressOn(grid, 'mouse');
      expect(changes).toEqual([[undefined, 'group'], ['group', 'right'], ['right', 'bottom'], ['bottom', undefined]]);
    });

    it('hides the controls of the others only once it is pressed', () => {
      const pressed = () => {
        TestBed.tick();
        return grid.classList.contains('kip-item-pressed');
      };
      edit();
      expect(pressed()).toBe(false);
      pressOn(items[2], 'mouse');
      expect(pressed()).toBe(true);
      press('Tab');
      expect(pressed()).toBe(false);
    });

    it('none once it is deleted, alone or with the group that holds it', () => {
      edit();
      pressOn(items[2].querySelector('#first')!, 'touch');
      keys.forget(items[1]);
      expect(shown()).toEqual(['first']);
      keys.forget(items[2]);
      expect(shown()).toEqual([]);
    });

    it('none after a press beside them, nor once the edit ends', () => {
      edit();
      pressOn(grid, 'mouse');
      expect(shown()).toEqual([]);
      expect(document.activeElement).toBe(document.body);
      pressOn(items[1], 'mouse');
      edit(false);
      expect(shown()).toEqual([]);
    });
  });

  it('asks for the options with Enter and the menu with Space, once per press', () => {
    edit();
    press('Enter');
    press('Enter', { repeat: true });
    press(' ');
    expect(fixture.componentInstance.said.mock.calls.map(([what, item]) => [what, item.id])).toEqual([['options', 'group'], ['menu', 'group']]);
  });

  it('asks for a move with an arrow, a resize with Shift, and leaves the shortcuts alone', () => {
    edit();
    press('ArrowRight');
    press('ArrowUp', { shiftKey: true });
    press('ArrowUp', { ctrlKey: true });
    expect(fixture.componentInstance.moved.mock.calls.map(([step]) => step)).toEqual([
      { item: items[2], dx: 1, dy: 0, resize: false }, { item: items[2], dx: 0, dy: -1, resize: true }
    ]);
  });

  it('goes to a widget that is clicked, even though gridstack prevents it', () => {
    edit();
    const content = items[0].appendChild(document.createElement('span'));
    content.addEventListener('mousedown', event => { event.preventDefault(); (document.activeElement as HTMLElement).blur(); });
    content.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    expect(focused()).toBe('bottom');
    expect(keys.current).toBe(items[0]);
  });

  it.each([true, false])('leaves Space to the buttons of the page, whose click is what its release does (edit: %s)', editing => {
    edit(editing);
    const release = new KeyboardEvent('keyup', { key: ' ', bubbles: true, cancelable: true });
    fixture.nativeElement.querySelector('#save').dispatchEvent(release);
    expect(release.defaultPrevented).toBe(false);
  });

  it('does nothing while something is dragged', () => {
    edit();
    TestBed.inject(DragStateService).isDragging.set(true);
    press('Enter');
    press('ArrowRight', { shiftKey: true });
    expect(fixture.componentInstance.said).not.toHaveBeenCalled();
    expect(fixture.componentInstance.moved).not.toHaveBeenCalled();
  });

  it('names each one by its title, else by its type', () => {
    edit();
    expect(items.map(item => item.getAttribute('aria-label'))).toEqual(['Numeric', 'Depth', 'Engines']);
  });

  it('gives the focus of one that goes to the next, not to what it holds, else to the one before', () => {
    edit();
    expect(keys.heirOf(items[2])?.id).toBe('right');
    expect(keys.heirOf(items[0])?.id).toBe('right');
  });

  it('leaves nothing on the widgets once the edit ends', () => {
    edit();
    edit(false);
    expect(grid.querySelector('[tabindex], [role], [aria-label]')).toBeNull();
    expect(keys.current).toBeUndefined();
  });
});
