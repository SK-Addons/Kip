import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DashboardService } from './dashboard.service';
import { uiEventService } from './uiEvent.service';
import { WidgetMenuService } from './widget-menu.service';

describe('WidgetMenuService', () => {
  const actions = { deleteWidget: vi.fn(), duplicateWidget: vi.fn(), copyWidget: vi.fn(), cutWidget: vi.fn(), fillGroup: vi.fn() };
  const isDashboardStatic = signal(false);
  const isDragging = signal(false);
  const widgetClipboard = signal<object | null>(null);
  const openSheet = vi.fn();
  let dismissed: Subject<string | undefined>;
  let service: WidgetMenuService;
  const open = () => service.open(document.createElement('div'), 'widget-1');

  beforeEach(() => {
    vi.clearAllMocks();
    isDashboardStatic.set(false);
    isDragging.set(false);
    widgetClipboard.set(null);
    dismissed = new Subject();
    openSheet.mockReturnValue({ afterDismissed: () => dismissed });
    TestBed.configureTestingModule({
      providers: [
        { provide: DashboardService, useValue: { ...actions, isDashboardStatic, widgetClipboard } },
        { provide: uiEventService, useValue: { isDragging } },
        { provide: MatBottomSheet, useValue: { open: openSheet } }
      ]
    });
    service = TestBed.inject(WidgetMenuService);
  });

  it.each([
    ['duplicate', 'duplicateWidget'],
    ['copy', 'copyWidget'],
    ['cut', 'cutWidget'],
    ['delete', 'deleteWidget']
  ] as const)('runs the %s action on the widget', (action, method) => {
    open();

    dismissed.next(action);

    expect(actions[method]).toHaveBeenCalledExactlyOnceWith('widget-1');
  });

  it.each(['add', 'paste'] as const)('runs the %s action where an empty area of a group was pressed', action => {
    service.open(document.createElement('div'), 'group-1', { x: 120, y: 80 });

    dismissed.next(action);

    expect(actions.fillGroup).toHaveBeenCalledExactlyOnceWith('group-1', action, { x: 120, y: 80 });
  });

  it('also deletes a group from its empty area', () => {
    service.open(document.createElement('div'), 'group-1', { x: 120, y: 80 });

    dismissed.next('delete');

    expect(actions.deleteWidget).toHaveBeenCalledExactlyOnceWith('group-1');
  });

  it('offers Paste in an empty area only when a widget is copied', () => {
    const openedData = () => openSheet.mock.lastCall?.[1].data.emptyArea;
    const openEmptyArea = () => {
      service.open(document.createElement('div'), 'group-1', { x: 120, y: 80 });
      dismissed.next(undefined);
    };

    openEmptyArea();
    expect(openedData()).toEqual({ canPaste: false });

    widgetClipboard.set({});
    openEmptyArea();
    expect(openedData()).toEqual({ canPaste: true });

    open();
    expect(openedData()).toBeUndefined();
  });

  it('runs nothing when the menu is dismissed', () => {
    open();

    dismissed.next(undefined);

    Object.values(actions).forEach(action => expect(action).not.toHaveBeenCalled());
  });

  it('opens once, until it closes', () => {
    open();
    open();
    expect(openSheet).toHaveBeenCalledTimes(1);

    dismissed.next(undefined);
    open();
    expect(openSheet).toHaveBeenCalledTimes(2);
  });

  it('does not open on a locked dashboard, nor during a move', () => {
    isDashboardStatic.set(true);
    open();
    isDashboardStatic.set(false);
    isDragging.set(true);
    open();

    expect(openSheet).not.toHaveBeenCalled();
  });

  it('ends the move that the press had started', () => {
    const item = document.createElement('div');
    item.className = 'grid-stack-item';
    const prepareDragDrop = vi.fn();
    Object.assign(item, { gridstackNode: { grid: { prepareDragDrop } } });

    service.open(item.appendChild(document.createElement('div')), 'widget-1');

    expect(prepareDragDrop).toHaveBeenCalledExactlyOnceWith(item, true);
  });
});
