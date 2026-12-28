import { createEnvironmentInjector, EnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogRef, MatDialogState } from '@angular/material/dialog';
import { firstValueFrom, of, Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { DialogService, type IWidgetChoice } from './dialog.service';
import { DialogShellComponent, type DialogShellData } from '../../kip-ui/shared/dialog-shell/dialog-shell.component';
import type { WidgetConfigFile, WidgetDefinition } from '../widget/widget-definition';
import { WIDGET_OPTIONS_FORM_DATA, WidgetOptionsFormComponent } from '../../kip-ui/widget-options/widget-options-form/widget-options-form.component';

describe('DialogService', () => {
  let service: DialogService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(DialogService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('opens the options of a widget with the title given', async () => {
    const open = vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({ afterClosed: () => of(undefined) } as unknown as MatDialogRef<unknown>);

    const group: WidgetConfigFile = { DEFAULT_CONFIG: { title: 'Group' } };

    await service.openWidgetOptions({ title: 'Engines' }, 'Container Options', group);

    expect(open.mock.calls[0][1]?.data).toMatchObject({
      title: 'Container Options', providers: [{ provide: WIDGET_OPTIONS_FORM_DATA, useValue: { widget: group } }]
    });
  });

  it('titles the options of a widget "<subject> · Options", and "Widget Options" without a subject', async () => {
    const open = vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({ afterClosed: () => of(undefined) } as unknown as MatDialogRef<unknown>);
    const widget: WidgetConfigFile = { DEFAULT_CONFIG: { title: 'Depth' } };

    await service.openWidgetOptions({ title: 'Depth' }, undefined, widget, 'Depth');
    await service.openWidgetOptions({ title: 'Depth' }, undefined, widget);

    expect(open.mock.calls.map(([, options]) => options?.data)).toMatchObject([{ title: 'Options', subject: 'Depth' }, { title: 'Widget Options' }]);
  });

  it('opens no options for a widget with nothing to set', async () => {
    const open = vi.spyOn(TestBed.inject(MatDialog), 'open');

    expect(await service.openWidgetOptions({}, undefined, { DEFAULT_CONFIG: { filterSelfPaths: true } })).toBeUndefined();
    expect(open).not.toHaveBeenCalled();
  });

  it('opens the options that a widget declares, with its config', async () => {
    const open = vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({ afterClosed: () => of(undefined) } as unknown as MatDialogRef<unknown>);
    const config = { title: 'Depth', showMin: true };
    const widget: WidgetConfigFile = { DEFAULT_CONFIG: { title: 'Label', showMin: false }, OPTIONS: [{ kind: 'toggle', key: 'showMin', label: 'Show Min' }] };

    await service.openWidgetOptions(config, undefined, widget);

    expect(open.mock.calls[0][0]).toBe(DialogShellComponent);
    // One size, within the screen; full screen on a phone.
    expect(open.mock.calls[0][1]).toMatchObject({
      width: '760px', height: '760px', maxHeight: 'calc(100dvh - 32px)', panelClass: ['kip-dialog-shell', 'kip-dialog-flow']
    });
    expect(open.mock.calls[0][1]?.data).toEqual({
      title: 'Widget Options', content: WidgetOptionsFormComponent, action: 'Save', fullScreenOnPhone: true,
      providers: [{ provide: WIDGET_OPTIONS_FORM_DATA, useValue: { config, widget, adding: false } }]
    });
  });

  it('opens a dialog of a widget with the component and the panel class the widget gives', () => {
    const open = vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({ afterClosed: () => of(false) } as unknown as MatDialogRef<unknown>);
    class WidgetDialog {}

    service.openWidgetDialog({ title: 'Target', content: WidgetDialog }, 'ais-dialog-panel').subscribe();

    expect(open.mock.calls[0][1]).toMatchObject({ panelClass: ['kip-dialog-shell', 'ais-dialog-panel'], data: { content: WidgetDialog } });
  });

  it('closes the dialogs it opened, as canceled, and not the ones of another instance', async () => {
    const dialogs = createEnvironmentInjector([DialogService], TestBed.inject(EnvironmentInjector)).get(DialogService);
    const answers: unknown[] = [];
    dialogs.openChoiceDialog({ title: 'Session', message: [], primaryLabel: 'OK' }).subscribe(answer => answers.push(answer));
    service.openChoiceDialog({ title: 'App', message: [], primaryLabel: 'OK' }).subscribe(answer => answers.push(answer));
    const open = TestBed.inject(MatDialog).openDialogs;
    const appDialog = open[1];
    TestBed.tick();

    await dialogs.closeAll();

    expect(answers).toEqual([false]);
    expect(open).toEqual([appDialog]);
    appDialog.close();
  });

  describe('the first start question', () => {
    it('asks nothing, and starts fresh, when there is nothing to choose', async () => {
      const open = vi.spyOn(TestBed.inject(MatDialog), 'open');
      let keep: boolean | undefined;

      service.openFirstStartDialog({ browserConfig: false, device: false }).subscribe(answer => keep = answer);

      expect(keep).toBe(false);
      expect(open).not.toHaveBeenCalled();
    });

    it('asks over the startup spinner, without a way to close it unanswered', () => {
      const open = vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({ afterClosed: () => new Subject() } as unknown as MatDialogRef<unknown>);

      service.openFirstStartDialog({ browserConfig: true, device: false }).subscribe();

      expect(open.mock.calls[0][1]).toMatchObject({ disableClose: true, backdropClass: 'cdk-overlay-transparent-backdrop' });
    });
  });

  it.each([['server', true, 'on the server'], ['browser', true, 'in this browser'], ['server', false, 'on the server']] as const)('E9 asks to upgrade or start fresh, over the startup spinner (%s)', (place, originalStays, where) => {
    const open = vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({ afterClosed: () => new Subject() } as unknown as MatDialogRef<unknown>);

    service.openUpgradeDialog(place, originalStays);

    const [, options] = open.mock.calls[0];
    expect(options).toMatchObject({ disableClose: true, data: { primaryLabel: 'Upgrade', secondaryLabel: 'Start fresh' } });
    const { message } = options!.data as { message: string[] };
    expect(message[0]).toContain(where);
    expect(message.slice(1)).toEqual(originalStays ? [`A copy of the original stays ${where}.`] : []);
  });

  it('CF-U1 asks an admin about Global\'s configurations, over the startup spinner', () => {
    const open = vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({ afterClosed: () => new Subject() } as unknown as MatDialogRef<unknown>);

    service.openTemplatesUpgradeDialog();

    expect(open.mock.calls[0][1]).toMatchObject({
      disableClose: true,
      data: { title: 'Old Templates Found', message: [expect.stringContaining('upgrade them into templates')], primaryLabel: 'Upgrade', secondaryLabel: 'Start fresh' }
    });
  });

  it('R4 asks to start fresh or cancel, says why, and needs an answer', async () => {
    const answered = firstValueFrom(service.openStartFreshDialog('It is too old.').afterClosed());
    TestBed.tick();
    const dialog = document.querySelector('mat-dialog-container')!;
    expect(dialog.textContent).toContain('It is too old. Do you want to start fresh?');
    expect(dialog.querySelector('[data-action="close"]')).toBeNull();

    dialog.querySelector<HTMLButtonElement>('[data-action="secondary"]')!.click();

    expect(await answered).toBe(false);
  });

  describe('the Add Widget dialog', () => {
    const text = { name: 'Text', selector: 'widget-text', config: { DEFAULT_CONFIG: { title: 'Text' } } } as unknown as WidgetDefinition;
    const plain = { name: 'Anchor', selector: 'widget-anchor', config: { DEFAULT_CONFIG: {} } } as unknown as WidgetDefinition;
    let afterClosed: Subject<unknown>;
    let dialog: { close: Mock; componentInstance: { show: Mock; whileLoading: Mock } };
    let list: DialogShellData;
    let state: MatDialogState;
    let choice: IWidgetChoice | undefined;
    const choose = (widget: WidgetDefinition) => (list.inputs!['choose'] as (widget: WidgetDefinition) => Promise<void>)(widget);

    beforeEach(() => {
      afterClosed = new Subject();
      state = MatDialogState.OPEN;
      dialog = { close: vi.fn(), componentInstance: { show: vi.fn(), whileLoading: vi.fn(<T>(work: Promise<T>) => work) } };
      vi.spyOn(TestBed.inject(MatDialog), 'open').mockImplementation((_, config) => {
        list = config?.data as DialogShellData;
        return { ...dialog, afterClosed: () => afterClosed, getState: () => state } as unknown as MatDialogRef<unknown>;
      });
      choice = undefined;
      service.openAddWidgetDialog(async chosen => { choice = chosen; });
    });

    it('opens on the list, and hands each choice over with the list still open', async () => {
      await choose(text);

      expect(list.title).toBe('Add Widget');
      expect(choice?.widget).toBe(text);
      expect(dialog.close).not.toHaveBeenCalled();
    });

    it('shows the options of the chosen widget in the same dialog, with Add, and gives the config the user adds', async () => {
      await choose(text);
      const added = choice!.options({ title: 'Text' }, 'New Text');

      await vi.waitFor(() => expect(dialog.componentInstance.show).toHaveBeenCalledWith(expect.objectContaining({ title: 'New Text', action: 'Add', back: expect.any(Function) })));
      afterClosed.next({ title: 'Speed' });

      expect(await added).toEqual({ title: 'Speed' });
    });

    it('goes back to the list from the options, and adds nothing', async () => {
      await choose(text);
      const added = choice!.options({ title: 'Text' }, 'New Text');
      await vi.waitFor(() => expect(dialog.componentInstance.show).toHaveBeenCalled());

      (dialog.componentInstance.show.mock.lastCall![0] as DialogShellData).back!();

      expect(dialog.componentInstance.show).toHaveBeenLastCalledWith(list);
      expect(await added).toBeUndefined();
    });

    it('adds nothing once the user has closed the dialog', async () => {
      await choose(plain);
      state = MatDialogState.CLOSED;

      expect(await choice!.options({}, 'New Anchor')).toBeUndefined();
      expect(dialog.close).not.toHaveBeenCalled();
    });

    it('adds a widget with nothing to set without showing its options, and closes', async () => {
      await choose(plain);

      expect(await choice!.options({}, 'New Anchor')).toEqual({});
      expect(dialog.componentInstance.show).not.toHaveBeenCalled();
      expect(dialog.close).toHaveBeenCalledTimes(1);
    });
  });
});
