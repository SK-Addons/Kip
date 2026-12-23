import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { GridStackNode } from 'gridstack';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WidgetRuntimeDirective } from '../../../core/widget/widget-runtime.directive';
import { DashboardService } from '../../../core/dashboard/dashboard.service';
import { ToastService } from '../../../core/ui/toast.service';
import { WidgetEditService } from '../../../core/dashboard/widget-edit.service';
import { GroupWidgetComponent } from './group-widget.component';

describe('GroupWidgetComponent', () => {
  let component: GroupWidgetComponent;
  let fixture: ComponentFixture<GroupWidgetComponent>;
  const widgetEdit = { openMenu: vi.fn(), openOptions: vi.fn<WidgetEditService['openOptions']>() };
  const toast = { show: vi.fn() };
  const dashboard = {
    isEditMode: signal(true)
  };
  /** The group's element in gridstack's markup: the group's item, then its content, then its sub-grid. */
  let groupContent: HTMLElement;
  let subGridEl: HTMLElement;
  /** The group as gridstack sees it: 12 x 10 cells, with one widget of 5 x 8 cells. */
  let groupNode: GridStackNode;
  const subGrid = {
    el: undefined as HTMLElement | undefined,
    opts: { maxRow: 24 },
    engine: { placeAll: vi.fn((cells: Map<GridStackNode, object>) => cells.forEach((cell, node) => Object.assign(node, cell))), nodes: [] as GridStackNode[], getRow: () => Math.max(0, ...subGrid.engine.nodes.map(node => node.y! + node.h!)) },
    columns: 12,
    getColumn: () => subGrid.columns,
    column: vi.fn((count: number) => { subGrid.columns = count; }),
    willItFit: vi.fn(() => true),
    batchUpdate: vi.fn(),
    update: vi.fn((el: HTMLElement, { y }: { y: number }) => { subGrid.engine.nodes.find(node => node.el === el)!.y = y; }),
    updateOptions: vi.fn(({ row }: { row?: number }) => { if (row) subGrid.opts.maxRow = row; })
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    await TestBed.configureTestingModule({
      imports: [GroupWidgetComponent],
      providers: [
        { provide: DashboardService, useValue: dashboard },
        { provide: ToastService, useValue: toast },
        { provide: WidgetEditService, useValue: widgetEdit }
      ]
    })
    .compileComponents();

    fixture = TestBed.createComponent(GroupWidgetComponent);
    component = fixture.componentInstance;
    component._compRef = fixture.componentRef;
    fixture.componentRef.setInput('widgetProperties', {
      uuid: 'group-widget-test',
      type: 'group-widget',
      config: { displayName: 'Batteries', color: 'blue' }
    });
    const item = document.createElement('div');
    item.className = 'grid-stack-item';
    groupContent = item.appendChild(document.createElement('div'));
    groupContent.appendChild(fixture.nativeElement);
    subGridEl = groupContent.appendChild(document.createElement('div'));
    subGrid.el = subGridEl;
    subGrid.opts.maxRow = 24;
    subGrid.columns = 12;
    subGrid.engine.nodes = [{ x: 2, y: 0, w: 5, h: 8 }];
    groupNode = { w: 12, h: 10, minW: 3, minH: 4, subGrid } as unknown as GridStackNode;
    Object.assign(item, { gridstackNode: groupNode });
    document.body.appendChild(item);
    fixture.detectChanges();
  });

  afterEach(() => groupContent.parentElement?.remove());

  it('shows the title in the colour of the group', () => {
    expect(fixture.nativeElement.querySelector('widget-title').style.color).toBe('var(--kip-blue-color)');
  });

  it('opens its menu on itself', () => {
    component.openMenu();

    expect(widgetEdit.openMenu).toHaveBeenCalledExactlyOnceWith(fixture.nativeElement, 'group-widget-test');
  });

  it('tells its menu where an empty area is pressed, but not for the title', () => {
    const [emptyArea, title] = fixture.debugElement.queryAll(By.css('.group-surface, .title-surface'));
    const press = () => ({ x: 120, y: 80 });

    emptyArea.triggerEventHandler('press', press());
    expect(widgetEdit.openMenu).toHaveBeenLastCalledWith(fixture.nativeElement, 'group-widget-test', { x: 120, y: 80 });

    title.triggerEventHandler('press', press());
    expect(widgetEdit.openMenu).toHaveBeenLastCalledWith(fixture.nativeElement, 'group-widget-test');
  });

  it('has a move control in edit mode, with or without a title', () => {
    const moveControl = () => fixture.nativeElement.querySelector('.group-handle');
    expect(moveControl()).not.toBeNull();

    fixture.componentRef.injector.get(WidgetRuntimeDirective).setRuntimeConfig({ showLabel: false });
    fixture.detectChanges();
    expect(fixture.nativeElement.classList).not.toContain('has-title');
    expect(moveControl()).not.toBeNull();

    dashboard.isEditMode.set(false);
    fixture.detectChanges();
    expect(moveControl()).toBeNull();
    dashboard.isEditMode.set(true);
  });

  it.each([true, false])('opens its menu and its options from its move control, with a title: %s', showLabel => {
    fixture.componentRef.injector.get(WidgetRuntimeDirective).setRuntimeConfig({ showLabel });
    fixture.detectChanges();
    const moveControl = fixture.debugElement.query(By.css('.group-handle'));

    moveControl.triggerEventHandler('press', { x: 120, y: 10 });
    expect(widgetEdit.openMenu).toHaveBeenCalledExactlyOnceWith(fixture.nativeElement, 'group-widget-test');

    moveControl.triggerEventHandler('doubletap');
    expect(widgetEdit.openOptions).toHaveBeenCalledTimes(1);
  });

  it('keeps a touch on one of its widgets from reaching the group', () => {
    const onGroupTouch = vi.fn();
    groupContent.addEventListener('touchstart', onGroupTouch);
    const childItem = subGridEl.appendChild(document.createElement('div'));
    childItem.className = 'grid-stack-item';
    const childContent = childItem.appendChild(document.createElement('div'));
    const onChildTouch = vi.fn();
    childContent.addEventListener('touchstart', onChildTouch);

    childContent.dispatchEvent(new Event('touchstart', { bubbles: true }));

    expect(onChildTouch).toHaveBeenCalledTimes(1);
    expect(onGroupTouch).not.toHaveBeenCalled();
  });

  it('lets a touch on an empty area or on the title reach the group', () => {
    const onGroupTouch = vi.fn();
    groupContent.addEventListener('touchstart', onGroupTouch);

    subGridEl.dispatchEvent(new Event('touchstart', { bubbles: true }));
    fixture.nativeElement.dispatchEvent(new Event('touchstart', { bubbles: true }));

    expect(onGroupTouch).toHaveBeenCalledTimes(2);
  });

  it('gives its edited options to a copy', () => {
    widgetEdit.openOptions.mockImplementation(async (_type, _config, save) => save({ displayName: 'Engines', color: 'green' }));

    component.openOptions();

    const { widgetProperties } = component as unknown as { widgetProperties: () => { config: unknown } };
    expect(widgetProperties().config).toMatchObject({ displayName: 'Engines', color: 'green' });
  });

  it('restores the saved title and colour when the edit is canceled', () => {
    widgetEdit.openOptions.mockImplementation(async (_type, _config, save) => save({ displayName: 'Engines', color: 'green' }));
    const { runtime } = component as unknown as { runtime: { options: () => { displayName: string } } };
    const titleColor = () => fixture.nativeElement.querySelector('widget-title').style.color;
    component.openOptions();
    fixture.detectChanges();
    expect(runtime.options().displayName).toBe('Engines');
    expect(titleColor()).toBe('var(--kip-green-color)');

    // Gridstack gives the saved widget back when the dashboard loads its saved layout.
    component.deserialize({
      props: { widgetProperties: { type: 'group-widget', uuid: 'group-widget-test', config: { displayName: 'Batteries', color: 'blue' } } }
    });
    fixture.detectChanges();

    expect(runtime.options().displayName).toBe('Batteries');
    expect(titleColor()).toBe('var(--kip-blue-color)');
  });

  describe('its grid', () => {
    const saveOptions = (options: { showLabel: boolean; displayName?: string }) => {
      widgetEdit.openOptions.mockImplementation(async (_type, _config, save) => save({ displayName: 'Batteries', color: 'blue', ...options }));
      component.openOptions();
      fixture.detectChanges();
    };

    it('has the rows that the group covers, less one for the title', () => {
      expect(subGrid.opts.maxRow).toBe(9);
      expect(fixture.nativeElement.classList).toContain('has-title');
    });

    it.each([{ showLabel: false }, { showLabel: true, displayName: ' ' }])('gets the row of the title when the group has none: %o', options => {
      saveOptions(options);

      expect(subGrid.opts.maxRow).toBe(10);
      expect(fixture.nativeElement.classList).not.toContain('has-title');
      expect(fixture.nativeElement.querySelector('widget-title')).toBeNull();
    });

    it('refuses a title when its widgets use all the rows', () => {
      saveOptions({ showLabel: false });
      subGrid.engine.nodes = [{ x: 0, y: 0, w: 5, h: 10 }];

      saveOptions({ showLabel: true });

      expect(widgetEdit.openOptions).toHaveBeenCalledTimes(2);
      expect(subGrid.opts.maxRow).toBe(10);
      expect(fixture.nativeElement.classList).not.toContain('has-title');
      expect(toast.show).toHaveBeenCalledTimes(1);
    });

    it('gives its free first row to a new title when a widget uses the last one', () => {
      saveOptions({ showLabel: false });
      const createNode = (y: number, h: number): GridStackNode => ({ x: 0, y, w: 5, h, el: document.createElement('div') });
      const low = createNode(6, 4);
      const high = createNode(1, 5);
      subGrid.engine.nodes = [low, high];

      saveOptions({ showLabel: true });

      // The highest first: the other way, gridstack would push it.
      expect(subGrid.update.mock.calls).toEqual([[high.el, { y: 0 }], [low.el, { y: 5 }]]);
      expect(subGrid.opts.maxRow).toBe(9);
      expect(fixture.nativeElement.classList).toContain('has-title');
      expect(toast.show).not.toHaveBeenCalled();
    });

    it('keeps its widgets in their cells when its title is hidden, then shown again', () => {
      subGrid.engine.nodes = [{ x: 0, y: 1, w: 5, h: 8, el: document.createElement('div') }];

      saveOptions({ showLabel: false });
      saveOptions({ showLabel: true });

      expect(subGrid.update).not.toHaveBeenCalled();
      expect(subGrid.opts.maxRow).toBe(9);
      expect(fixture.nativeElement.classList).toContain('has-title');
    });

    it('does not move its widgets when the options of a group with a title change', () => {
      subGrid.engine.nodes = [{ x: 0, y: 3, w: 5, h: 4, el: document.createElement('div') }];

      saveOptions({ showLabel: true, displayName: 'Engines' });

      expect(subGrid.update).not.toHaveBeenCalled();
    });

    it('follows the size of the group', () => {
      groupNode.h = 14;

      component.fitGridToGroup();

      expect(subGrid.opts.maxRow).toBe(13);
    });

    describe('when it is resized', () => {
      const topRight = { left: false, top: true };
      const bottomLeft = { left: true, top: false };
      const widgets = () => subGrid.engine.nodes.map(({ x, y }) => [x, y]);

      beforeEach(() => {
        Object.assign(groupNode, { x: 4, y: 6, w: 12, h: 10 });
        subGrid.engine.nodes = [{ x: 3, y: 2, w: 4, h: 5 }, { x: 7, y: 4, w: 5, h: 5 }];
      });

      it.each([
        { corner: 'top right', moves: topRight, limits: { minW: 12, minH: 8 } },
        { corner: 'bottom left', moves: bottomLeft, limits: { minW: 9, minH: 10 } }
      ])('can lose the empty columns and rows on the sides of its $corner corner, not more', ({ moves, limits }) => {
        component.startResize(moves);
        expect(groupNode).toMatchObject(limits);

        component.stopResize();
        expect(groupNode).toMatchObject({ minW: 3, minH: 4 });
      });

      it.each([topRight, bottomLeft])('can lose all but its title when it is empty: %o', moves => {
        subGrid.engine.nodes = [];

        component.startResize(moves);

        expect(groupNode).toMatchObject({ minW: 3, minH: 4 });
      });

      it.each([
        { moves: topRight, size: { x: 4, y: 8, w: 12, h: 8 }, cells: [[3, 0], [7, 2]], change: 'smaller from its top right corner' },
        { moves: topRight, size: { x: 4, y: 5, w: 13, h: 11 }, cells: [[3, 3], [7, 5]], change: 'larger from its top right corner' },
        { moves: bottomLeft, size: { x: 7, y: 6, w: 9, h: 10 }, cells: [[0, 2], [4, 4]], change: 'smaller from its bottom left corner' },
        { moves: bottomLeft, size: { x: 3, y: 6, w: 13, h: 11 }, cells: [[4, 2], [8, 4]], change: 'larger from its bottom left corner' }
      ])('keeps its widgets where they are on the dashboard when it gets $change', ({ moves, size, cells }) => {
        component.startResize(moves);
        Object.assign(groupNode, size);
        component.followResize();

        expect(widgets()).toEqual(cells);
        expect(subGrid.columns).toBe(size.w);

        component.stopResize();
        expect(widgets()).toEqual(cells);
      });

      it('puts its widgets back when the resize is canceled', () => {
        component.startResize(bottomLeft);
        Object.assign(groupNode, { x: 7, y: 6, w: 9, h: 10 });
        component.followResize();
        Object.assign(groupNode, { x: 4, y: 6, w: 12, h: 10 }); // gridstack restores the group only

        component.stopResize();

        expect(widgets()).toEqual([[3, 2], [7, 4]]);
      });

      it('gets its columns back when a resize is canceled', () => {
        component.startResize(topRight);
        subGrid.columns = 15; // the group was made larger, then gridstack restored its size only

        component.stopResize();

        expect(subGrid.columns).toBe(12);
      });
    });

    it('takes a widget only at its full size', () => {
      expect(component.canTake({ w: 12, h: 2 })).toBe(true);
      expect(component.canTake({ w: 13, h: 2 })).toBe(false);

      subGrid.willItFit.mockReturnValueOnce(false);
      expect(component.canTake({ w: 4, h: 5 })).toBe(false);
    });

    it('always takes a widget that is already in it', () => {
      subGrid.willItFit.mockReturnValueOnce(false);

      expect(component.canTake({ w: 5, h: 8, grid: subGrid } as unknown as GridStackNode)).toBe(true);
    });
  });
});
