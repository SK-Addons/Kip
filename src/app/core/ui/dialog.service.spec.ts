import { createEnvironmentInjector, EnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { firstValueFrom, of, Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { DialogService, IWidgetChoice } from './dialog.service';
import { DialogShellComponent, type DialogShellData } from '../../kip-ui/shared/dialog-shell/dialog-shell.component';
import type { WidgetDefinition } from '../widget/widget-definition';
import type { WidgetConfigFile } from '../widget/widget-definition';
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

    await service.openWidgetOptions({ displayName: 'Engines' }, 'Container Options');

    expect(open.mock.calls[0][1]?.data).toMatchObject({
      title: 'Container Options', providers: [{ provide: WIDGET_OPTIONS_FORM_DATA, useValue: { widget: { DEFAULT_CONFIG: {} } } }]
    });
  });

  it('opens the options that a widget declares, with its config', async () => {
    const open = vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({ afterClosed: () => of(undefined) } as unknown as MatDialogRef<unknown>);
    const config = { displayName: 'Depth', showMin: true };
    const widget: WidgetConfigFile = { DEFAULT_CONFIG: { displayName: 'Label', showMin: false }, OPTIONS: [{ kind: 'toggle', key: 'showMin', label: 'Show Min' }] };

    await service.openWidgetOptions(config, undefined, widget);

    expect(open.mock.calls[0][0]).toBe(DialogShellComponent);
    expect(open.mock.calls[0][1]?.maxHeight).toBe('95dvh');
    expect(open.mock.calls[0][1]?.data).toEqual({
      title: 'Widget Options', content: WidgetOptionsFormComponent, action: 'Save',
      providers: [{ provide: WIDGET_OPTIONS_FORM_DATA, useValue: { config, widget } }]
    });
  });

  it('opens a dialog of a widget with the component and the panel class the widget gives', () => {
    const open = vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({ afterClosed: () => of(false) } as unknown as MatDialogRef<unknown>);
    class WidgetDialog {}

    service.openWidgetDialog({ title: 'Target', content: WidgetDialog }, 'ais-dialog-panel').subscribe();

    expect(open.mock.calls[0][1]).toMatchObject({ panelClass: 'ais-dialog-panel', data: { content: WidgetDialog } });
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

  it.each([['server', true, 'on the server'], ['browser', false, 'in this browser']] as const)('E9 asks to upgrade or start fresh, over the startup spinner (%s)', (place, originalStays, where) => {
    const open = vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({ afterClosed: () => new Subject() } as unknown as MatDialogRef<unknown>);

    service.openUpgradeDialog(place, originalStays);

    const [, options] = open.mock.calls[0];
    expect(options).toMatchObject({ disableClose: true, data: { primaryLabel: 'Upgrade', secondaryLabel: 'Start fresh' } });
    const { message } = options!.data as { message: string[] };
    expect(message[0]).toContain(where);
    expect(message).toHaveLength(originalStays ? 2 : 1);
  });

  it('R4 asks to start fresh or cancel, says why and where a copy stays, and needs an answer', async () => {
    const answered = firstValueFrom(service.openStartFreshDialog('It is too old.', 'browser').afterClosed());
    TestBed.tick();
    const dialog = document.querySelector('mat-dialog-container')!;
    expect(dialog.textContent).toContain('It is too old. Do you want to start fresh?');
    expect(dialog.textContent).toContain('in this browser');
    expect(dialog.querySelector('[data-action="close"]')).toBeNull();

    dialog.querySelector<HTMLButtonElement>('[data-action="secondary"]')!.click();

    expect(await answered).toBe(false);
  });

  describe('the widget list', () => {
    const text = { name: 'Text', selector: 'widget-text' } as WidgetDefinition;
    let afterClosed: Subject<unknown>;
    let list: { close: Mock };
    let choose: (widget: WidgetDefinition) => void;
    let choices: Mock<(choice: IWidgetChoice | undefined) => void>;

    beforeEach(() => {
      afterClosed = new Subject();
      list = { close: vi.fn(() => afterClosed.next(undefined)) };
      vi.spyOn(TestBed.inject(MatDialog), 'open').mockImplementation((_, config) => {
        choose = (config?.data as DialogShellData).inputs!['choose'] as typeof choose;
        return { ...list, afterClosed: () => afterClosed } as unknown as MatDialogRef<unknown>;
      });
      choices = vi.fn<(choice: IWidgetChoice | undefined) => void>();
      service.openSelectWidgetDialog().subscribe(choices);
    });

    it('gives the chosen widget and stays open until the caller closes it', () => {
      choose(text);

      expect(choices).toHaveBeenCalledExactlyOnceWith({ widget: text, closeList: expect.any(Function) });
      expect(list.close).not.toHaveBeenCalled();

      choices.mock.lastCall?.[0]?.closeList();

      expect(list.close).toHaveBeenCalledTimes(1);
      expect(choices).toHaveBeenCalledTimes(1);
    });

    it('gives nothing when the user closes it', () => {
      afterClosed.next(false);

      expect(choices).toHaveBeenCalledExactlyOnceWith(undefined);
    });
  });
});
