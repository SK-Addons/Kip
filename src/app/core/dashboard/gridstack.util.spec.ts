import { Component, viewChild, ViewContainerRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { GridStackEngine, type GridStack, type GridStackNode } from 'gridstack';
import type { NgGridStackNode } from 'gridstack/dist/angular';
import { describe, expect, it, vi } from 'vitest';
import { adoptWidgetView, GroupGridEngine, cancelPendingWidgetMove, findGridItem, findNearestFreePlace, findNextPlace, findNextSize, itemsInOrder, syncGroupCellHeight, watchGridHold } from './gridstack.util';

describe('cancelPendingWidgetMove', () => {
  function createItem(): { item: HTMLElement; content: HTMLElement; prepareDragDrop: ReturnType<typeof vi.fn> } {
    const item = document.createElement('div');
    item.className = 'grid-stack-item';
    const content = item.appendChild(document.createElement('div'));
    const prepareDragDrop = vi.fn();
    Object.assign(item, { gridstackNode: { grid: { prepareDragDrop } } });
    return { item, content, prepareDragDrop };
  }

  it('resets the drag and drop of the closest widget only', () => {
    const group = createItem();
    const child = createItem();
    group.content.appendChild(child.item);

    cancelPendingWidgetMove(child.content);

    expect(child.prepareDragDrop).toHaveBeenCalledExactlyOnceWith(child.item, true);
    expect(group.prepareDragDrop).not.toHaveBeenCalled();
  });

  it('does nothing outside a grid', () => {
    expect(() => cancelPendingWidgetMove(document.createElement('div'))).not.toThrow();
  });
});

describe('findGridItem', () => {
  const createGrid = (nodes: { id: string; subGrid?: GridStack }[]): GridStack =>
    ({ getGridItems: () => nodes.map(gridstackNode => ({ gridstackNode })) }) as unknown as GridStack;

  it('finds a widget in the grid and in its groups', () => {
    const grid = createGrid([{ id: 'group', subGrid: createGrid([{ id: 'child' }]) }, { id: 'top' }]);

    expect(findGridItem(grid, 'top')?.gridstackNode?.id).toBe('top');
    expect(findGridItem(grid, 'child')?.gridstackNode?.id).toBe('child');
    expect(findGridItem(grid, 'other')).toBeUndefined();
  });
});

describe('adoptWidgetView', () => {
  @Component({ template: '<ng-container #container />' })
  class GridStubComponent {
    readonly container = viewChild.required('container', { read: ViewContainerRef });
  }

  @Component({ template: 'widget' })
  class WidgetStubComponent {}

  function setup() {
    const createGrid = () => {
      const fixture = TestBed.createComponent(GridStubComponent);
      fixture.detectChanges();
      return fixture;
    };
    const first = createGrid();
    const second = createGrid();
    const ref = first.componentInstance.container().createComponent(WidgetStubComponent);
    const onDestroy = vi.fn();
    ref.onDestroy(onDestroy);
    // The widget as gridstack leaves it after a drop: shown by the second grid, its view still in the first.
    const node = {
      el: { _gridItemComp: { ref } },
      grid: { el: { _gridComp: { container: second.componentInstance.container() } } }
    } as unknown as NgGridStackNode;
    return { first, second, ref, node, onDestroy };
  }

  it('makes the widget live and die with the grid that shows it', () => {
    const { first, second, ref, node, onDestroy } = setup();

    adoptWidgetView(node);

    expect(second.nativeElement.contains(ref.location.nativeElement)).toBe(true);
    first.destroy();
    expect(onDestroy).not.toHaveBeenCalled();
    second.destroy();
    expect(onDestroy).toHaveBeenCalledTimes(1);
  });

  it('does nothing when the view is already in the right grid', () => {
    const { second, node } = setup();
    adoptWidgetView(node);
    const insert = vi.spyOn(second.componentInstance.container(), 'insert');

    adoptWidgetView(node);

    expect(insert).not.toHaveBeenCalled();
  });

  it('does nothing for an item without an Angular view', () => {
    expect(() => adoptWidgetView({ id: 'plain' })).not.toThrow();
  });
});

describe('findNearestFreePlace', () => {
  /** A 10x10 grid with one widget. */
  const createGrid = (widget: { x: number; y: number; w: number; h: number }): GridStack => ({
    getColumn: () => 10,
    opts: { maxRow: 10 },
    isAreaEmpty: (x: number, y: number, w: number, h: number) =>
      x >= widget.x + widget.w || x + w <= widget.x || y >= widget.y + widget.h || y + h <= widget.y
  }) as unknown as GridStack;
  const grid = createGrid({ x: 4, y: 0, w: 2, h: 10 });

  it('keeps the wanted cell when the widget fits there', () => {
    expect(findNearestFreePlace(grid, { x: 1, y: 3 }, { w: 3, h: 3 })).toEqual({ x: 1, y: 3 });
  });

  it('moves away from the edges of the grid', () => {
    expect(findNearestFreePlace(grid, { x: 9, y: 9 }, { w: 3, h: 4 })).toEqual({ x: 7, y: 6 });
  });

  it('goes beside a widget instead of over it', () => {
    expect(findNearestFreePlace(grid, { x: 3, y: 2 }, { w: 3, h: 3 })).toEqual({ x: 1, y: 2 });
  });

  it('finds nothing when no free place is large enough', () => {
    expect(findNearestFreePlace(grid, { x: 0, y: 0 }, { w: 5, h: 2 })).toBeNull();
  });

  it('can be told to keep the wanted cell covered', () => {
    const low = createGrid({ x: 0, y: 5, w: 10, h: 2 });

    expect(findNearestFreePlace(low, { x: 2, y: 4 }, { w: 3, h: 3 }, true)).toEqual({ x: 2, y: 2 });
    expect(findNearestFreePlace(low, { x: 2, y: 9 }, { w: 3, h: 4 })).toEqual({ x: 2, y: 1 });
    expect(findNearestFreePlace(low, { x: 2, y: 9 }, { w: 3, h: 4 }, true)).toBeNull();
  });
});

describe('syncGroupCellHeight', () => {
  it('gives the cell height of the grid to its groups, and to the groups inside them', () => {
    const createGrid = (subGrids: GridStack[], height = 0): GridStack => ({
      engine: { nodes: [{}, ...subGrids.map(subGrid => ({ subGrid }))] },
      getCellHeight: () => height,
      cellHeight: vi.fn((value: number) => { height = value; })
    }) as unknown as GridStack;
    const inner = createGrid([]);
    const outer = createGrid([inner]);

    syncGroupCellHeight(createGrid([outer], 33.5));

    expect(outer.getCellHeight()).toBe(33.5);
    expect(inner.getCellHeight()).toBe(33.5);
  });
});

describe('GroupGridEngine', () => {
  it('keeps a widget where it was last put when the group gets back to an earlier width', () => {
    const engine = new GroupGridEngine({ column: 12, mode: 'float' });
    const node = engine.addNode({ id: 'widget', x: 0, y: 0, w: 3, h: 2 });
    const resize = (from: number, to: number) => {
      engine.column = to;
      (engine as unknown as { columnChanged: (from: number, to: number, layout: string) => void }).columnChanged(from, to, 'none');
    };

    resize(12, 10);
    engine.moveNode(node, { x: 5, y: 1, w: 4, h: 2 });
    resize(10, 12);

    expect(node).toMatchObject({ x: 5, y: 1, w: 4, h: 2 });
  });

  it('puts all the widgets in their new cells, even those that others still take', () => {
    const onChange = vi.fn<(nodes: GridStackNode[]) => void>();
    const engine = new GroupGridEngine({ column: 12, maxRow: 10, mode: 'float', onChange });
    const [left, right] = [{ x: 0, y: 1, w: 4, h: 5 }, { x: 4, y: 1, w: 4, h: 5 }].map(node => engine.addNode(node));

    for (const shift of [2, -3]) {
      onChange.mockClear();
      const cells = new Map([left, right].map(node => [node, { x: node.x! + Math.max(shift, -node.x!), y: node.y! + shift + 1 }]));
      const expected = [...cells.values()];

      engine.placeAll(cells);

      expect([left, right].map(({ x, y, w, h }) => ({ x, y, w, h }))).toEqual(expected.map(cell => ({ ...cell, w: 4, h: 5 })));
      expect(onChange.mock.lastCall?.[0]).toHaveLength(2); // written to the page
    }
  });
});

describe('watchGridHold', () => {
  it('tells each hold that arms a widget or a resize control, in a group too, until it stops', async () => {
    const grid = document.createElement('div');
    const item = grid.appendChild(document.createElement('div'));
    item.className = 'grid-stack-item';
    const child = item.appendChild(document.createElement('div'));
    child.className = 'grid-stack-item';
    const handle = child.appendChild(document.createElement('div'));
    const dial = child.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'svg'));
    const onHold = vi.fn();
    const stop = watchGridHold(grid, onHold);
    const changes = () => new Promise(resolve => setTimeout(resolve));

    dial.classList.add('state-warn'); // a widget's own classes, SVG too
    item.classList.add('ui-draggable-armed');
    await changes();
    item.classList.add('ui-draggable-dragging'); // still armed: the same hold
    await changes();
    handle.classList.add('ui-resizable-armed');
    await changes();
    expect(onHold).toHaveBeenCalledTimes(2);

    stop();
    child.classList.add('ui-draggable-armed');
    await changes();
    expect(onHold).toHaveBeenCalledTimes(2);
  });
});

describe('with the keyboard', () => {
  /** A grid of 10 by 10 with these widgets. */
  const gridOf = (...nodes: GridStackNode[]) => {
    const engine = new GridStackEngine({ column: 10, maxRow: 10, mode: 'float', nodes: nodes.map((node, index) => Object.assign(node, { _id: index + 1 })) });
    return { getColumn: () => 10, opts: { maxRow: 10 }, engine } as unknown as GridStack;
  };

  it('lists the widgets as they are read, those of a group after it', () => {
    const item = (id: string, x: number, y: number, held?: unknown[]) => ({ gridstackNode: { id, x, y, subGrid: held && { getGridItems: () => held } } });
    const grid = { getGridItems: () => [item('low', 0, 5), item('right', 4, 0), item('group', 0, 0, [item('b', 1, 1), item('a', 1, 0)])] } as unknown as GridStack;
    expect(itemsInOrder(grid).map(({ gridstackNode }) => gridstackNode?.id)).toEqual(['group', 'a', 'b', 'right', 'low']);
  });

  it('moves a widget to the next cell, past those in the way, and not out of the grid', () => {
    const moved: GridStackNode = { x: 0, y: 0, w: 2, h: 2 };
    const grid = gridOf(moved, { x: 3, y: 0, w: 3, h: 1 });
    expect(findNextPlace(grid, moved, 1, 0)).toEqual({ x: 1, y: 0 });
    moved.x = 1;
    expect(findNextPlace(grid, moved, 1, 0)).toEqual({ x: 6, y: 0 });
    expect(findNextPlace(grid, moved, 0, 1)).toEqual({ x: 1, y: 1 });
    expect(findNextPlace(grid, moved, 0, -1)).toBeNull();
    moved.x = 8;
    expect(findNextPlace(grid, moved, 1, 0)).toBeNull();
  });

  it('resizes a widget within its limits and the free room', () => {
    const resized: GridStackNode = { x: 0, y: 7, w: 2, h: 3, minW: 2, minH: 2 };
    const grid = gridOf(resized, { x: 3, y: 9, w: 3, h: 1 });
    expect(findNextSize(grid, resized, 1, 0)).toEqual({ w: 3, h: 3 });
    expect(findNextSize(grid, resized, 0, -1)).toEqual({ w: 2, h: 2 });
    expect(findNextSize(grid, resized, -1, 0)).toBeNull();
    expect(findNextSize(grid, resized, 0, 1)).toBeNull();
    resized.w = 3;
    expect(findNextSize(grid, resized, 1, 0)).toBeNull();
  });
});
