import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfigService } from '../../../../core/config/config.service';
import { configAccessFor } from '../../../../core/config/config-access';
import { DataService } from '../../../../core/data/data.service';
import { DialogService } from '../../../../core/ui/dialog.service';
import { ToastService } from '../../../../core/ui/toast.service';
import { sessionOf } from '../../../../../test-helpers/session.test-helper';
import { ConfigurationsTabComponent } from './configurations-tab.component';

describe('ConfigurationsTabComponent', () => {
  const access = signal(configAccessFor(sessionOf('user', { name: 'crew', level: 'readwrite' })));
  const lost = signal({ lost: false });
  const config = {
    access,
    profile: signal({ id: 'p-1', name: 'Cruise' }),
    editing: signal<{ id: string; name: string } | null>(null),
    profiles: signal([{ id: 'p-1', name: 'Cruise' }, { id: 'p-2', name: 'Race' }]),
    templates: signal([{ id: 't-1', name: 'Boat standard' }, { id: 't-2', name: 'Anchor watch' }]),
    defaultTemplate: signal<{ sourceId: string | null; changedSince: boolean } | null>({ sourceId: 't-1', changedSince: false }),
    disablePathValidation: signal(false),
    setDisablePathValidation: vi.fn(),
    refreshProfiles: vi.fn().mockResolvedValue(true),
    refreshTemplates: vi.fn().mockResolvedValue(true),
    openProfile: vi.fn().mockResolvedValue('ok'),
    newProfile: vi.fn().mockResolvedValue('ok'),
    newTemplate: vi.fn().mockResolvedValue('ok'),
    deleteProfile: vi.fn().mockResolvedValue('ok'),
    editTemplate: vi.fn().mockResolvedValue('ok'),
    renameProfile: vi.fn().mockResolvedValue('ok'),
    uploadProfile: vi.fn().mockResolvedValue('ok'),
    readProfile: vi.fn().mockResolvedValue({ ok: true, statusCode: 200, data: { name: 'Race', app: null, theme: null, dashboards: [] } })
  };
  const openShellDialog = vi.fn();
  const sheetOpen = vi.fn();
  const toastShow = vi.fn();

  /** The action the bottom sheet closes with. */
  const chooseInSheet = (key: string | undefined) => sheetOpen.mockReturnValue({ afterDismissed: () => of(key) });

  const render = () => {
    TestBed.configureTestingModule({
      imports: [ConfigurationsTabComponent],
      providers: [
        provideRouter([]),
        { provide: ConfigService, useValue: config },
        { provide: DataService, useValue: { dataStreamLost: lost } },
        { provide: DialogService, useValue: { openShellDialog } },
        { provide: MatBottomSheet, useValue: { open: sheetOpen } },
        { provide: ToastService, useValue: { show: toastShow } }
      ]
    });
    const fixture = TestBed.createComponent(ConfigurationsTabComponent);
    fixture.detectChanges();
    return fixture;
  };
  const rows = (element: HTMLElement) => [...element.querySelectorAll<HTMLButtonElement>('button.row')];
  const settle = async (fixture: ReturnType<typeof render>) => {
    await fixture.whenStable();
    fixture.detectChanges();
  };

  beforeEach(() => {
    access.set(configAccessFor(sessionOf('user', { name: 'crew', level: 'readwrite' })));
    lost.set({ lost: false });
    config.editing.set(null);
    vi.clearAllMocks();
    config.openProfile.mockResolvedValue('ok');
  });

  it('CF-C says it needs Read/Write access to a read-only session, and shows nothing else', () => {
    access.set(configAccessFor(sessionOf('user', { name: 'guest', level: 'readonly' })));
    const element = render().nativeElement as HTMLElement;

    expect(element.textContent).toContain('Configurations needs Read/Write access.');
    expect(rows(element)).toHaveLength(0);
  });

  it('CF-B1 lists the profiles, the open one selected, and reads them again when the tab opens (CF-G4)', () => {
    const element = render().nativeElement as HTMLElement;

    expect(config.refreshProfiles).toHaveBeenCalled();
    expect(element.querySelector('settings-section:first-of-type h2')?.textContent).toBe('Profiles');
    expect(element.querySelector('mat-button-toggle-group')).toBeNull();
    expect(rows(element).map(row => [row.querySelector('.lead')?.textContent, row.querySelector('.name')?.textContent, row.getAttribute('aria-current')])).toEqual([
      ['check_circle', 'Cruise', 'true'],
      ['dashboard', 'Race', null]
    ]);
  });

  it('CF-B2 opens a profile from its actions, and says so', async () => {
    chooseInSheet('open');
    const fixture = render();

    rows(fixture.nativeElement)[1].click();
    await settle(fixture);

    const [, options] = sheetOpen.mock.calls[0];
    expect(options.data.actions.map(({ key }: { key: string }) => key)).toEqual(['open', 'rename', 'duplicate', 'delete', 'download']);
    expect(config.openProfile).toHaveBeenCalledWith('p-2');
    expect(toastShow).toHaveBeenCalledWith('“Race” opened.', 3000, true, 'confirmation');
  });

  it('CF-B2 gives the open profile no Open and no Delete', async () => {
    chooseInSheet(undefined);
    const fixture = render();

    rows(fixture.nativeElement)[0].click();
    await settle(fixture);

    expect(sheetOpen.mock.calls[0][1].data.actions.map(({ key }: { key: string }) => key)).toEqual(['rename', 'duplicate', 'download']);
  });

  it('CF-B2 deletes a profile once asked, and says why when it fails', async () => {
    chooseInSheet('delete');
    openShellDialog.mockReturnValue(of(true));
    config.deleteProfile.mockResolvedValue('failed');
    const fixture = render();

    rows(fixture.nativeElement)[1].click();
    await settle(fixture);

    expect(openShellDialog.mock.calls[0][0]).toMatchObject({ title: 'Delete “Race”?', action: 'Delete', focusAction: true });
    expect(config.deleteProfile).toHaveBeenCalledWith('p-2');
    expect(toastShow).toHaveBeenCalledWith(expect.stringContaining('could not be saved'), 0, false, 'problem');
  });

  it('CF-B3 makes a new profile from what is chosen: None, the templates, Demo', async () => {
    openShellDialog.mockReturnValue(of({ name: 'Regatta', source: 't-1' }));
    const fixture = render();

    fixture.nativeElement.querySelector('[data-action="new"]').click();
    await settle(fixture);

    const [dialog] = openShellDialog.mock.calls[0];
    expect(dialog).toMatchObject({ title: 'New profile', action: 'Create' });
    expect(dialog.inputs.taken).toEqual(['Cruise', 'Race']);
    expect(dialog.inputs.sources).toEqual([
      { value: 'empty', label: 'None' },
      { value: 't-1', label: 'Boat standard', hint: 'Default' },
      { value: 't-2', label: 'Anchor watch' },
      { value: 'demo', label: 'Demo' }
    ]);
    expect(config.newProfile).toHaveBeenCalledWith('Regatta', { kind: 'template', id: 't-1' });
  });

  it('CF-G3 greys the actions and says so while the server is lost', () => {
    lost.set({ lost: true });
    const element = render().nativeElement as HTMLElement;

    expect(element.textContent).toContain('The Signal K server can’t be reached.');
    expect(rows(element).every(row => row.disabled)).toBe(true);
  });

  describe('CF-B5 upload', () => {
    /** Picks a file in the browser's picker. */
    const pick = async (fixture: ReturnType<typeof render>, name: string, text: string) => {
      const picker = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>('input[type="file"]')!;
      Object.defineProperty(picker, 'files', { value: [new File([text], name, { type: 'application/json' })], configurable: true });
      picker.dispatchEvent(new Event('change'));
      await vi.waitFor(() => expect(openShellDialog).toHaveBeenCalled());
      await settle(fixture);
    };
    const kip5 = JSON.stringify({ name: 'Fleet', app: { configVersion: 13 }, theme: null, dashboards: [] });

    it('asks for the name, filled in from the file, then makes the profile and opens it', async () => {
      openShellDialog.mockReturnValue(of({ name: 'Fleet' }));
      const fixture = render();

      await pick(fixture, 'fleet.json', kip5);

      expect(openShellDialog.mock.calls[0][0]).toMatchObject({ title: 'Upload profile', inputs: { file: 'fleet.json', kind: 'KIP profile', name: 'Fleet', older: false, taken: ['Cruise', 'Race'], shown: 'Cruise' } });
      expect(config.uploadProfile).toHaveBeenCalledWith(JSON.parse(kip5), 'Fleet', undefined);
    });

    it('CF-U2 says a file of an earlier KIP is updated, and names it after the file', async () => {
      openShellDialog.mockReturnValue(of(false));
      const fixture = render();

      await pick(fixture, 'kip-4-backup.json', JSON.stringify({ app: { configVersion: 12 }, theme: null, dashboards: [] }));

      expect(openShellDialog.mock.calls[0][0].inputs).toMatchObject({ kind: 'Earlier KIP configuration', older: true, name: 'kip-4-backup' });
      expect(config.uploadProfile).not.toHaveBeenCalled();
    });

    it('says the name the engine gives when both are kept', async () => {
      openShellDialog.mockReturnValue(of({ name: 'Race', choice: 'keep-both' }));
      const fixture = render();

      await pick(fixture, 'race.json', kip5);

      expect(config.refreshProfiles).toHaveBeenCalled();
      expect(config.uploadProfile).toHaveBeenCalledWith(JSON.parse(kip5), 'Race', 'keep-both');
      await vi.waitFor(() => expect(toastShow).toHaveBeenCalledWith('“Race 2” uploaded and opened.', 3000, true, 'confirmation'));
    });

    it.each([
      ['a too old KIP\'s', JSON.stringify({ app: { configVersion: 10 }, theme: null, dashboards: [] }), 'no longer supported'],
      ['a newer KIP\'s', JSON.stringify({ app: { configVersion: 99 }, theme: null, dashboards: [] }), 'This file is from a newer version of KIP.'],
      ['no KIP', 'notes', 'This file is not a KIP configuration.']
    ])('makes nothing of %s file, and says why', async (_, text, why) => {
      openShellDialog.mockReturnValue(of(false));
      const fixture = render();

      await pick(fixture, 'file.json', text);

      expect(openShellDialog.mock.calls[0][0]).toMatchObject({ title: 'Can’t use this file', action: 'OK', noCancel: true, inputs: { refused: expect.stringContaining(why) } });
      expect(config.uploadProfile).not.toHaveBeenCalled();
    });
  });

  it('CF-B6 downloads a profile as a file named after it', async () => {
    chooseInSheet('download');
    const createObjectURL = vi.fn().mockReturnValue('blob:kip');
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const fixture = render();

    rows(fixture.nativeElement)[1].click();
    await settle(fixture);

    expect(config.readProfile).toHaveBeenCalledWith('p-2');
    expect((click.mock.instances[0] as unknown as HTMLAnchorElement).download).toBe('Race.json');
    expect(toastShow).toHaveBeenCalledWith('Race.json downloaded.', 3000, true, 'confirmation');
    click.mockRestore();
  });

  describe('admin', () => {
    beforeEach(() => access.set(configAccessFor(sessionOf('user', { name: 'skipper', level: 'admin' }))));

    it('CF-S1 switches between the profiles and the templates, the default one marked', async () => {
      const fixture = render();
      const element = fixture.nativeElement as HTMLElement;
      expect(element.querySelector('settings-section:first-of-type h2')).toBeNull();

      element.querySelectorAll<HTMLButtonElement>('mat-button-toggle button')[1].click();
      await settle(fixture);

      expect(TestBed.inject(Router).url).toBe('/?view=templates');
      expect(element.querySelector('.text')?.textContent).toBe('Starting points anyone can use for a new profile.');
      expect(rows(element).map(row => row.querySelector('.sub')?.textContent ?? '')).toEqual(['Default template', '']);
    });

    it('CF-A1 shows the templates when its address names them, where Done comes back to', async () => {
      const fixture = render();
      await TestBed.inject(Router).navigateByUrl('/?view=templates');
      await settle(fixture);

      expect((fixture.nativeElement as HTMLElement).querySelector('.text')?.textContent).toBe('Starting points anyone can use for a new profile.');
    });

    it('keeps the templates shown after a visit to another tab, whose address names no list', async () => {
      const fixture = render();
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('mat-button-toggle button')[1].click();
      await settle(fixture);

      await TestBed.inject(Router).navigateByUrl('/');
      await settle(fixture);

      expect((fixture.nativeElement as HTMLElement).querySelector('.text')?.textContent).toBe('Starting points anyone can use for a new profile.');
    });

    it('CF-A1 edits a template from its actions', async () => {
      chooseInSheet('edit');
      const fixture = render();
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('mat-button-toggle button')[1].click();
      await settle(fixture);

      rows(fixture.nativeElement)[1].click();
      await settle(fixture);

      expect(sheetOpen.mock.calls[0][1].data.actions.map(({ key }: { key: string }) => key)).toEqual(['edit', 'rename', 'duplicate', 'delete', 'set-default', 'download']);
      expect(config.editTemplate).toHaveBeenCalledWith('t-2');
    });

    it('CF-B2 offers to save one of the admin\'s profiles as a template', async () => {
      chooseInSheet(undefined);
      const fixture = render();

      rows(fixture.nativeElement)[1].click();
      await settle(fixture);

      expect(sheetOpen.mock.calls[0][1].data.actions.slice(-2)).toMatchObject([{ key: 'save-as-template', group: 2 }, { key: 'download', group: 2 }]);
    });
  });
});
