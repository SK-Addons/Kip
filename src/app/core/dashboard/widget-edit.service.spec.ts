import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DashboardService } from './dashboard.service';
import { DragStateService } from './drag-state.service';
import type { IWidgetSvcConfig } from '../interfaces/widgets-interface';
import { DialogService } from '../ui/dialog.service';
import { WidgetEditService } from './widget-edit.service';

describe('WidgetEditService', () => {
  const actions = { deleteWidget: vi.fn(), duplicateWidget: vi.fn(), copyWidget: vi.fn(), cutWidget: vi.fn(), fillGroup: vi.fn() };
  const isEditMode = signal(true);
  const isDragging = signal(false);
  const widgetClipboard = signal<object | null>(null);
  const openSheet = vi.fn();
  const openDialog = vi.fn<(config: IWidgetSvcConfig) => unknown>();
  let dismissed: Subject<string | undefined>;
  let closed: Subject<IWidgetSvcConfig | undefined>;
  let service: WidgetEditService;
  const open = () => service.openMenu(document.createElement('div'), 'widget-1');

  beforeEach(() => {
    vi.clearAllMocks();
    isEditMode.set(true);
    isDragging.set(false);
    widgetClipboard.set(null);
    dismissed = new Subject();
    closed = new Subject();
    openDialog.mockReturnValue({ afterClosed: () => closed });
    openSheet.mockReturnValue({ afterDismissed: () => dismissed });
    TestBed.configureTestingModule({
      providers: [
        { provide: DashboardService, useValue: { ...actions, isEditMode, widgetClipboard, draftChanged: signal(0) } },
        { provide: DragStateService, useValue: { isDragging } },
        { provide: DialogService, useValue: { openWidgetOptions: openDialog } },
        { provide: MatBottomSheet, useValue: { open: openSheet } }
      ]
    });
    service = TestBed.inject(WidgetEditService);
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
    service.openMenu(document.createElement('div'), 'group-1', { x: 120, y: 80 });

    dismissed.next(action);

    expect(actions.fillGroup).toHaveBeenCalledExactlyOnceWith('group-1', action, { x: 120, y: 80 });
  });

  it('also deletes a group from its empty area', () => {
    service.openMenu(document.createElement('div'), 'group-1', { x: 120, y: 80 });

    dismissed.next('delete');

    expect(actions.deleteWidget).toHaveBeenCalledExactlyOnceWith('group-1');
  });

  it('offers Paste in an empty area only when a widget is copied', () => {
    const openedData = () => openSheet.mock.lastCall?.[1].data.emptyArea;
    const openEmptyArea = () => {
      service.openMenu(document.createElement('div'), 'group-1', { x: 120, y: 80 });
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
    isEditMode.set(false);
    open();
    isEditMode.set(true);
    isDragging.set(true);
    open();

    expect(openSheet).not.toHaveBeenCalled();
  });

  it('ends the move that the press had started', () => {
    const item = document.createElement('div');
    item.className = 'grid-stack-item';
    const prepareDragDrop = vi.fn();
    Object.assign(item, { gridstackNode: { grid: { prepareDragDrop } } });

    service.openMenu(item.appendChild(document.createElement('div')), 'widget-1');

    expect(prepareDragDrop).toHaveBeenCalledExactlyOnceWith(item, true);
  });

  describe('options', () => {
    const config: IWidgetSvcConfig = { displayName: 'Depth', paths: {} };
    const save = vi.fn();

    it('gives the saved config to the widget', () => {
      service.openOptions(config, save, 'Container Options');
      expect(openDialog).toHaveBeenCalledExactlyOnceWith(config, 'Container Options');

      closed.next({ displayName: 'Keel' });

      expect(save).toHaveBeenCalledExactlyOnceWith({ displayName: 'Keel' });
      // The edit's draft follows: a chart's dataset records with its new options before Save.
      expect(TestBed.inject(DashboardService).draftChanged()).toBe(1);
    });

    it('leaves the widget as it was when the dialog is canceled, whatever was changed in it', () => {
      const original = structuredClone(config);
      service.openOptions(config, save);
      const edited = openDialog.mock.lastCall![0];
      edited.displayName = 'Keel';
      (edited.paths as Record<string, unknown>)['added'] = {};

      closed.next(undefined);

      expect(save).not.toHaveBeenCalled();
      expect(config).toEqual(original);
    });

    it('do not open on a locked dashboard', () => {
      isEditMode.set(false);

      service.openOptions(config, save);

      expect(openDialog).not.toHaveBeenCalled();
    });

    it('open once, until they close', () => {
      service.openOptions(config, save);
      service.openOptions(config, save);
      expect(openDialog).toHaveBeenCalledTimes(1);

      closed.next(undefined);
      service.openOptions(config, save);
      expect(openDialog).toHaveBeenCalledTimes(2);
    });

    it('are never open together with the menu', () => {
      service.openOptions(config, save);
      open();
      expect(openSheet).not.toHaveBeenCalled();

      closed.next(undefined);
      open();
      service.openOptions(config, save);
      expect(openSheet).toHaveBeenCalledTimes(1);
      expect(openDialog).toHaveBeenCalledTimes(1);
    });

    it('can open for the widget that the menu of a group has just added', () => {
      actions.fillGroup.mockImplementationOnce(() => service.openOptions(config, save));
      service.openMenu(document.createElement('div'), 'group-1', { x: 120, y: 80 });

      dismissed.next('add');

      expect(openDialog).toHaveBeenCalledTimes(1);
    });
  });
});
