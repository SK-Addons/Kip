import { CdkDrag } from '@angular/cdk/drag-drop';
import { DebugElement } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { By } from '@angular/platform-browser';
import { Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DialogDashboardPageEditorData } from '../../../core/interfaces/dialog-data';
import { DashboardService } from '../../../core/services/dashboard.service';
import { DialogService } from '../../../core/services/dialog.service';
import { DragStateService } from '../../../core/services/drag-state.service';
import { autoScrollStep, DashboardsEditorComponent } from './dashboards-editor.component';
import { loadDashboards } from '../../../../test-helpers/config.test-helper';

describe('DashboardsManageComponent', () => {
  let component: DashboardsEditorComponent;
  let fixture: ComponentFixture<DashboardsEditorComponent>;

  const grab = (tile: DebugElement) =>
    tile.nativeElement.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, detail: 1, buttons: 1, screenX: 1 }));
  const move = () => [40, 80].forEach(clientX => document.dispatchEvent(new MouseEvent('mousemove', { clientX, bubbles: true })));
  /** The CDK ends a move after its animation. */
  const dropped = () => vi.waitFor(() => expect(TestBed.inject(DragStateService).isDragging()).toBe(false));

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DashboardsEditorComponent]
    })
    .compileComponents();
    loadDashboards([{ id: 'first', name: 'Dashboard 1', icon: 'dashboard-dashboard', configuration: [] }]);

    fixture = TestBed.createComponent(DashboardsEditorComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('opens the options once for an Enter key that comes twice, and again after they are closed', () => {
    const closed = new Subject<DialogDashboardPageEditorData | false>();
    const open = vi.spyOn(TestBed.inject(DialogService), 'openDashboardPageEditorDialog')
      .mockReturnValue({ afterClosed: () => closed } as unknown as ReturnType<DialogService['openDashboardPageEditorDialog']>);
    const dashboards = TestBed.inject(DashboardService).dashboards;
    loadDashboards([{ id: 'a', name: 'Sailing', icon: 'dashboard-dashboard', configuration: [], collapseSplitShell: false }]);
    fixture.detectChanges();
    const tile: HTMLElement = fixture.nativeElement.querySelector('.dashboard-item');
    const pressEnter = () => tile.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));

    pressEnter();
    pressEnter();
    expect(open).toHaveBeenCalledTimes(1);

    closed.next({ ...open.mock.calls[0][0], collapseSplitShell: true });
    expect(dashboards()[0].collapseSplitShell).toBe(true);

    pressEnter();
    expect(open).toHaveBeenCalledTimes(2);
  });

  it('deletes the dashboard whose menu was opened, even when the list changed meanwhile', () => {
    loadDashboards(['a', 'b', 'c'].map(id => ({ id, name: id, configuration: [] })));
    fixture.detectChanges();
    const dismissed = new Subject<string>();
    vi.spyOn(fixture.debugElement.injector.get(MatBottomSheet), 'open')
      .mockReturnValue({ afterDismissed: () => dismissed } as unknown as ReturnType<MatBottomSheet['open']>);
    const remove = vi.spyOn(TestBed.inject(DashboardService), 'delete').mockImplementation(() => undefined);

    (component as unknown as { openMenu(index: number): void }).openMenu(2);
    loadDashboards(['b', 'c'].map(id => ({ id, name: id, configuration: [] })));
    dismissed.next('delete');

    expect(remove).toHaveBeenCalledExactlyOnceWith('c');
  });

  it('opens the menu of a tile with Space, without scrolling the list', () => {
    const open = vi.spyOn(fixture.debugElement.injector.get(MatBottomSheet), 'open')
      .mockReturnValue({ afterDismissed: () => new Subject() } as unknown as ReturnType<MatBottomSheet['open']>);
    const space = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });

    fixture.nativeElement.querySelector('.dashboard-item').dispatchEvent(space);

    expect(open).toHaveBeenCalledTimes(1);
    expect(space.defaultPrevented).toBe(true);
  });

  it('adds a dashboard from one button, which a Tab only goes past', () => {
    const open = vi.spyOn(TestBed.inject(DialogService), 'openDashboardPageEditorDialog')
      .mockReturnValue({ afterClosed: () => new Subject() } as unknown as ReturnType<DialogService['openDashboardPageEditorDialog']>);
    const add: HTMLButtonElement = fixture.nativeElement.querySelector('.dashboard-item-add');

    expect(add.tagName).toBe('BUTTON');
    expect(add.querySelectorAll('button, [tabindex]').length).toBe(0);
    add.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    expect(open).not.toHaveBeenCalled();

    add.click();
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('ends the pending move of a pressed tile: it would follow the pointer behind the menu', async () => {
    const open = vi.spyOn(fixture.debugElement.injector.get(MatBottomSheet), 'open')
      .mockReturnValue({ afterDismissed: () => new Subject() } as unknown as ReturnType<MatBottomSheet['open']>);
    const tile = fixture.debugElement.query(By.directive(CdkDrag));
    const started = vi.fn();
    tile.injector.get(CdkDrag).started.subscribe(started);

    grab(tile);
    tile.triggerEventHandler('press');
    move();
    expect(open).toHaveBeenCalledTimes(1);
    expect(started).not.toHaveBeenCalled();

    grab(tile);
    move();
    expect(started).toHaveBeenCalledTimes(1);
    document.dispatchEvent(new MouseEvent('mouseup'));
    await dropped();
  });

  it('tells the app while a tile is moved: no gesture must be recognized meanwhile', async () => {
    const { isDragging } = TestBed.inject(DragStateService);

    grab(fixture.debugElement.query(By.directive(CdkDrag)));
    expect(isDragging()).toBe(false);
    move();
    expect(isDragging()).toBe(true);

    document.dispatchEvent(new MouseEvent('mouseup'));
    await dropped();
  });

  it('does not leave the app in a move when the page is left during one', () => {
    grab(fixture.debugElement.query(By.directive(CdkDrag)));
    move();

    fixture.destroy();

    expect(TestBed.inject(DragStateService).isDragging()).toBe(false);
  });
});

describe('autoScrollStep', () => {
  // A list from 100 to 900 px: 100 px bands at the top and bottom.
  it('leaves the list still away from its edges', () => {
    expect(autoScrollStep(500, 100, 900)).toBe(0);
    expect(autoScrollStep(800, 100, 900)).toBe(0);
  });

  it('scrolls down near the bottom and up near the top, faster closer to the edge', () => {
    expect(autoScrollStep(850, 100, 900)).toBe(6);
    expect(autoScrollStep(900, 100, 900)).toBe(12);
    expect(autoScrollStep(150, 100, 900)).toBe(-6);
    expect(autoScrollStep(100, 100, 900)).toBe(-12);
  });

  it('keeps the fastest step when the pointer goes past an edge', () => {
    expect(autoScrollStep(950, 100, 900)).toBe(12);
    expect(autoScrollStep(40, 100, 900)).toBe(-12);
  });

  it('narrows the bands on a short list, so its middle never scrolls', () => {
    expect(autoScrollStep(250, 100, 400)).toBe(0);
  });
});
