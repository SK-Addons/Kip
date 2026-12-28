import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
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
    renameProfile: vi.fn().mockResolvedValue('ok')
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
    expect(element.querySelector('.entries h2')?.textContent).toBe('Profiles');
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
    expect(options.data.actions.map(({ key }: { key: string }) => key)).toEqual(['open', 'rename', 'duplicate', 'delete']);
    expect(config.openProfile).toHaveBeenCalledWith('p-2');
    expect(toastShow).toHaveBeenCalledWith('“Race” opened.', 3000, true, 'confirmation');
  });

  it('CF-B2 gives the open profile no Open and no Delete', async () => {
    chooseInSheet(undefined);
    const fixture = render();

    rows(fixture.nativeElement)[0].click();
    await settle(fixture);

    expect(sheetOpen.mock.calls[0][1].data.actions.map(({ key }: { key: string }) => key)).toEqual(['rename', 'duplicate']);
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

  describe('admin', () => {
    beforeEach(() => access.set(configAccessFor(sessionOf('user', { name: 'skipper', level: 'admin' }))));

    it('CF-S1 switches between the profiles and the templates, the default one marked', async () => {
      const fixture = render();
      const element = fixture.nativeElement as HTMLElement;
      expect(element.querySelector('.entries h2')).toBeNull();

      element.querySelectorAll<HTMLButtonElement>('mat-button-toggle button')[1].click();
      fixture.detectChanges();

      expect(element.querySelector('.text')?.textContent).toBe('Starting points anyone can use for a new profile.');
      expect(rows(element).map(row => row.querySelector('.sub')?.textContent ?? '')).toEqual(['Default template', '']);
    });

    it('CF-A1 edits a template from its actions', async () => {
      chooseInSheet('edit');
      const fixture = render();
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('mat-button-toggle button')[1].click();
      fixture.detectChanges();

      rows(fixture.nativeElement)[1].click();
      await settle(fixture);

      expect(sheetOpen.mock.calls[0][1].data.actions.map(({ key }: { key: string }) => key)).toEqual(['edit', 'rename', 'duplicate', 'delete', 'set-default']);
      expect(config.editTemplate).toHaveBeenCalledWith('t-2');
    });

    it('CF-B2 offers to save one of the admin\'s profiles as a template', async () => {
      chooseInSheet(undefined);
      const fixture = render();

      rows(fixture.nativeElement)[1].click();
      await settle(fixture);

      expect(sheetOpen.mock.calls[0][1].data.actions.at(-1)).toMatchObject({ key: 'save-as-template', group: 2 });
    });
  });
});
