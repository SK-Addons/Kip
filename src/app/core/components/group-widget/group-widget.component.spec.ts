import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { GridStackNode } from 'gridstack';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppService } from '../../services/app-service';
import { DashboardService } from '../../services/dashboard.service';
import { DialogService } from '../../services/dialog.service';
import { ToastService } from '../../services/toast.service';
import { WidgetMenuService } from '../../services/widget-menu.service';
import { GroupWidgetComponent } from './group-widget.component';

describe('GroupWidgetComponent', () => {
  let component: GroupWidgetComponent;
  let fixture: ComponentFixture<GroupWidgetComponent>;
  const widgetMenu = { open: vi.fn() };
  const dialog = { openWidgetOptions: vi.fn() };
  const toast = { show: vi.fn() };
  const dashboard = {
    isDashboardStatic: signal(false)
  };
  /** The group's element in gridstack's markup: the group's item, then its content, then its sub-grid. */
  let groupContent: HTMLElement;
  let subGridEl: HTMLElement;
  /** The group as gridstack sees it: 12 x 10 cells, with one widget of 5 x 8 cells. */
  let groupNode: GridStackNode;
  const subGrid = {
    el: undefined as HTMLElement | undefined,
    opts: { maxRow: 24 },
    engine: { nodes: [] as GridStackNode[], getRow: () => Math.max(0, ...subGrid.engine.nodes.map(node => node.y! + node.h!)) },
    columns: 12,
    getColumn: () => subGrid.columns,
    column: vi.fn((count: number) => { subGrid.columns = count; }),
    willItFit: vi.fn(() => true),
    updateOptions: vi.fn(({ row }: { row?: number }) => { if (row) subGrid.opts.maxRow = row; })
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    await TestBed.configureTestingModule({
      imports: [GroupWidgetComponent],
      providers: [
        { provide: DashboardService, useValue: dashboard },
        { provide: DialogService, useValue: dialog },
        { provide: ToastService, useValue: toast },
        { provide: WidgetMenuService, useValue: widgetMenu },
        { provide: AppService, useValue: { cssThemeColorRoles$: of({ blue: 'blue', green: 'green' }) } }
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
    const { titleColor } = component as unknown as { titleColor: () => string };

    expect(titleColor()).toBe('blue');
  });

  it('opens its menu on itself', () => {
    component.openBottomSheet(new Event('press'));

    expect(widgetMenu.open).toHaveBeenCalledExactlyOnceWith(fixture.nativeElement, 'group-widget-test');
  });

  it('tells its menu where an empty area is pressed, but not for the title', () => {
    const [emptyArea, title] = fixture.debugElement.queryAll(By.css('.widgetOverlay'));
    const press = () => new CustomEvent('press', { detail: { x: 120, y: 80 } });

    emptyArea.triggerEventHandler('press', press());
    expect(widgetMenu.open).toHaveBeenLastCalledWith(fixture.nativeElement, 'group-widget-test', { x: 120, y: 80 });

    title.triggerEventHandler('press', press());
    expect(widgetMenu.open).toHaveBeenLastCalledWith(fixture.nativeElement, 'group-widget-test');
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
    dialog.openWidgetOptions.mockReturnValue({ afterClosed: () => of({ displayName: 'Engines', color: 'green' }) });

    component.openWidgetOptions(new Event('doubletap'));

    const { widgetProperties } = component as unknown as { widgetProperties: () => { config: unknown } };
    expect(widgetProperties().config).toMatchObject({ displayName: 'Engines', color: 'green' });
  });

  it('restores the saved title and colour when the edit is canceled', () => {
    dialog.openWidgetOptions.mockReturnValue({ afterClosed: () => of({ displayName: 'Engines', color: 'green' }) });
    const { titleColor, runtime } = component as unknown as {
      titleColor: () => string;
      runtime: { options: () => { displayName: string } };
    };
    component.openWidgetOptions(new Event('doubletap'));
    fixture.detectChanges();
    expect(runtime.options().displayName).toBe('Engines');
    expect(titleColor()).toBe('green');

    // Gridstack gives the saved widget back when the dashboard loads its saved layout.
    component.deserialize({
      props: { widgetProperties: { type: 'group-widget', uuid: 'group-widget-test', config: { displayName: 'Batteries', color: 'blue' } } }
    });
    fixture.detectChanges();

    expect(runtime.options().displayName).toBe('Batteries');
    expect(titleColor()).toBe('blue');
  });

  describe('its grid', () => {
    const saveOptions = (options: { showLabel: boolean; displayName?: string }) => {
      dialog.openWidgetOptions.mockReturnValue({ afterClosed: () => of({ displayName: 'Batteries', color: 'blue', ...options }) });
      component.openWidgetOptions(new Event('doubletap'));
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

      expect(dialog.openWidgetOptions).toHaveBeenCalledTimes(2);
      expect(subGrid.opts.maxRow).toBe(10);
      expect(fixture.nativeElement.classList).not.toContain('has-title');
      expect(toast.show).toHaveBeenCalledTimes(1);
    });

    it('follows the size of the group', () => {
      groupNode.h = 14;

      component.fitGridToGroup();

      expect(subGrid.opts.maxRow).toBe(13);
    });

    it('limits a resize to the room of its widgets, then gives the group its own limits back', () => {
      component.startResize();
      expect(groupNode).toMatchObject({ minW: 7, minH: 9 });

      component.stopResize();
      expect(groupNode).toMatchObject({ minW: 3, minH: 4 });
    });

    it('gets its columns back when a resize is canceled', () => {
      component.startResize();
      subGrid.columns = 15; // the group was made larger, then gridstack restored its size only

      component.stopResize();

      expect(subGrid.columns).toBe(12);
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
