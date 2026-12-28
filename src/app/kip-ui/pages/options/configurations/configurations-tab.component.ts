import { Component, computed, effect, inject, input, linkedSignal, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormField } from '@angular/forms/signals';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { MatButton } from '@angular/material/button';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { MatIcon } from '@angular/material/icon';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom, map } from 'rxjs';
import { ConfigService } from '../../../../core/config/config.service';
import type { IShownEntry, TConfigOutcome, TNewSource } from '../../../../core/config/config-collection';
import { liveForm } from '../../../../core/config/live-form';
import { DataService } from '../../../../core/data/data.service';
import { DialogService } from '../../../../core/ui/dialog.service';
import { ToastService } from '../../../../core/ui/toast.service';
import { SettingsItemComponent } from '../shared/settings-item/settings-item.component';
import { SettingsSectionComponent } from '../shared/settings-section/settings-section.component';
import { SettingsWarningComponent } from '../../../shared/settings-warning/settings-warning.component';
import { ConfigurationActionsComponent, IConfigurationAction, IConfigurationActionsData } from './configuration-actions/configuration-actions.component';
import { ConfigurationQuestionComponent } from './configuration-question/configuration-question.component';
import { ConfigurationUploadComponent, IConfigurationUploadResult } from './configuration-upload/configuration-upload.component';
import { examineUpload, profileActions, sameName, TEntryAction, templateActions, TUploadRefusal, uniqueName } from '../../../../core/config/config-rules';
import { ConfigurationNameComponent, IConfigurationNameResult, IConfigurationSourceChoice } from './configuration-name/configuration-name.component';

/** The list shown: the session's profiles, or Global's templates (an admin's switch). */
type TView = 'profiles' | 'templates';

/** A row of the list, as it shows. */
interface IRow extends IShownEntry {
  icon: string;
  /** The open profile, or the template being edited: the selected item (CF-B1). */
  selected: boolean;
  sub: string;
  /** What a screen reader says of it. */
  label: string;
}

const TEXTS: Record<TView, string> = {
  profiles: 'Keep other setups to work on, and switch between them.',
  templates: 'Starting points anyone can use for a new profile.'
};

/** How each action shows in the sheet: its label, its icon, and its group (the second starts at Save as template). */
const ACTIONS: Record<TEntryAction, Omit<IConfigurationAction, 'key'>> = {
  open: { label: 'Open', icon: 'folder_open', group: 1 },
  edit: { label: 'Edit', icon: 'edit', group: 1 },
  rename: { label: 'Rename', icon: 'edit_note', group: 1 },
  duplicate: { label: 'Duplicate', icon: 'add_to_photos', group: 1 },
  delete: { label: 'Delete', icon: 'delete_forever', group: 1 },
  'save-as-template': { label: 'Save as template', icon: 'stacks', group: 2 },
  'set-default': { label: 'Set as default template', icon: 'sailing', group: 2 },
  'update-default': { label: 'Update the default template', icon: 'sailing', group: 2 },
  'remove-default': { label: 'Remove as default template', icon: 'sailing', group: 2 },
  download: { label: 'Download', icon: 'download', group: 2 }
};
const shownAction = (key: TEntryAction): IConfigurationAction => ({ key, ...ACTIONS[key] });

/** Whether a name is the one shown now. */
const sameNameAs = (name: string, shown: string | null): boolean => shown !== null && sameName(name, shown);

/** Why KIP cannot use a file uploaded (CF-B5). */
const REFUSALS: Record<TUploadRefusal, string> = {
  newer: 'This file is from a newer version of KIP. Update KIP, then upload it again.',
  'too-old': 'This file is from a version of KIP that is no longer supported.',
  'not-kip': 'This file is not a KIP configuration.'
};

/** What a failed operation tells, by its outcome. */
const FAILED: Partial<Record<TConfigOutcome, string>> = {
  'name-required': 'A name is required.',
  'name-taken': 'This name is already in use.',
  'not-found': 'This item no longer exists. It may have been deleted on another device.',
  unusable: 'This configuration cannot be used with this version of KIP.',
  refused: 'You do not have permission to do this.',
  failed: 'Your changes could not be saved. Check the connection to Signal K and try again.'
};

/**
 * The Configurations tab of the Options page (`profiles-scenarios.md` §4, §5, §8): the profiles, and for an admin the
 * templates, one list at a time. A tap on a row opens its actions; New makes one from a template. Each operation
 * goes through `ConfigService`, and says how it ended.
 */
@Component({
  selector: 'configurations-tab',
  templateUrl: './configurations-tab.component.html',
  styleUrl: './configurations-tab.component.scss',
  imports: [
    SettingsSectionComponent, SettingsItemComponent, SettingsWarningComponent, MatButton, MatButtonToggleGroup, MatButtonToggle, MatIcon,
    MatSlideToggle, FormField
  ]
})
export class ConfigurationsTabComponent {
  /** The tab is the one shown: the lists are read again each time it opens (CF-G4). */
  public readonly active = input(true);

  protected readonly config = inject(ConfigService);
  private readonly dialogs = inject(DialogService);
  private readonly toast = inject(ToastService);
  private readonly sheet = inject(MatBottomSheet);
  private readonly connectionLost = inject(DataService).dataStreamLost;

  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  /** The list the address names (`?view=templates`), as Done in the template mode does; null when it names none. */
  private readonly viewAsked = toSignal(this.route.queryParamMap.pipe(map(params => params.get('view'))), { requireSync: true });
  /** The list shown: the one the address names, else the one shown before, as after a visit to another tab. */
  protected readonly view = linkedSignal<string | null, TView>({
    source: this.viewAsked,
    computation: (asked, previous) => asked === 'templates' || asked === 'profiles' ? asked : previous?.value ?? 'profiles'
  });
  /** The session can save its configuration: else the tab says it needs Read/Write access (D16). */
  protected readonly canManage = computed(() => this.config.access().canReplace);
  protected readonly isAdmin = computed(() => this.config.access().canWriteGlobal);
  protected readonly showsTemplates = computed(() => this.isAdmin() && this.view() === 'templates');
  /** The server is gone (CF-G3): the actions wait for it. A browser session is not affected. */
  protected readonly lost = computed(() => this.config.access().storage !== 'browser' && this.connectionLost().lost);
  /** An operation is under way. */
  protected readonly busy = signal(false);
  /** The actions wait: for an operation under way, or for the server. */
  protected readonly locked = computed(() => this.busy() || this.lost());
  protected readonly text = computed(() => TEXTS[this.showsTemplates() ? 'templates' : 'profiles']);

  protected readonly rows = computed<IRow[]>(() => this.showsTemplates() ? this.templateRows() : this.profileRows());

  protected readonly advanced = liveForm(
    computed(() => ({ disablePathValidation: this.config.disablePathValidation() })),
    ({ disablePathValidation }) => this.config.setDisablePathValidation(disablePathValidation === true)
  );

  constructor() {
    effect(() => {
      if (!this.active() || !this.canManage()) return;
      untracked(() => {
        void this.config.refreshProfiles();
        void this.config.refreshTemplates();
      });
    });
  }

  private profileRows(): IRow[] {
    const open = this.config.editing() ? null : this.config.profile()?.id;
    return (this.config.profiles() ?? []).map(entry => {
      const selected = entry.id === open;
      return { ...entry, selected, icon: selected ? 'check_circle' : 'dashboard', sub: '', label: `${entry.name}${selected ? ', open now' : ''}: its actions` };
    });
  }

  private templateRows(): IRow[] {
    const editing = this.config.editing()?.id;
    const defaultTemplate = this.config.defaultTemplate();
    return (this.config.templates() ?? []).map(entry => {
      const selected = entry.id === editing;
      const isDefault = defaultTemplate?.sourceId === entry.id;
      const sub = isDefault ? (defaultTemplate?.changedSince ? 'Default template · changed since it was set' : 'Default template') : '';
      return { ...entry, selected, icon: isDefault ? 'sailing' : 'stacks', sub, label: `${entry.name}${isDefault ? ', default template' : ''}${selected ? ', being edited' : ''}: its actions` };
    });
  }

  /** Shows the profiles or the templates: the address changes in place, without a step in the history. */
  protected show(view: TView): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: { view }, replaceUrl: true });
  }

  /** Opens a row's actions (CF-B2, CF-A2). */
  protected async openActions(row: IRow): Promise<void> {
    const templates = this.showsTemplates();
    const data: IConfigurationActionsData = { name: row.name, actions: templates ? this.templateActions(row) : this.profileActions(row) };
    const chosen = await firstValueFrom(this.sheet.open<ConfigurationActionsComponent, IConfigurationActionsData, string>(ConfigurationActionsComponent, {
      data, autoFocus: 'first-tabbable'
    }).afterDismissed());
    if (chosen) await this.run(chosen, row, templates);
  }

  private profileActions(row: IRow): IConfigurationAction[] {
    return profileActions({ open: row.id === this.config.profile()?.id, shown: row.selected, admin: this.isAdmin() }).map(shownAction);
  }

  private templateActions(row: IRow): IConfigurationAction[] {
    const defaultTemplate = this.config.defaultTemplate();
    const isDefault = defaultTemplate?.sourceId === row.id;
    return templateActions({ editing: row.selected, isDefault, changedSince: isDefault && !!defaultTemplate?.changedSince }).map(shownAction);
  }

  private async run(action: string, row: IRow, templates: boolean): Promise<void> {
    const name = `“${row.name}”`;
    switch (action) {
      case 'open': return this.tell(this.config.openProfile(row.id), `${name} opened.`);
      case 'edit': return this.tell(this.config.editTemplate(row.id), null);
      case 'duplicate': return this.tell(templates ? this.config.duplicateTemplate(row.id) : this.config.duplicateProfile(row.id), `${templates ? 'Template ' : ''}“${row.name} copy” added.`);
      case 'save-as-template': return this.tell(this.config.saveAsTemplate(row.id), `${name} saved as a template.`);
      case 'set-default':
      case 'update-default': return this.tell(this.config.setDefaultTemplate(row.id), `${name} is now the default template.`);
      case 'remove-default': return this.tell(this.config.removeDefaultTemplate(), 'No default template: newcomers start empty.');
      case 'download': return this.download(row, templates);
      case 'rename': return this.rename(row, templates);
      case 'delete': return this.delete(row, templates);
    }
  }

  private async rename(row: IRow, templates: boolean): Promise<void> {
    const named = await this.askName(templates, templates ? 'Rename template' : 'Rename profile', 'Rename', row.name, row.id, null);
    if (named) await this.tell(templates ? this.config.renameTemplate(row.id, named.name) : this.config.renameProfile(row.id, named.name), `Renamed “${named.name}”.`);
  }

  private async delete(row: IRow, templates: boolean): Promise<void> {
    const isDefault = templates && this.config.defaultTemplate()?.sourceId === row.id;
    const asked = await firstValueFrom(this.dialogs.openShellDialog<boolean>({
      title: templates ? `Delete the template “${row.name}”?` : `Delete “${row.name}”?`,
      content: ConfigurationQuestionComponent,
      inputs: { text: !templates ? 'This cannot be undone.' : isDefault ? 'It is the default template: newcomers will start empty. Profiles made from it don’t change.' : 'Profiles made from it don’t change. This cannot be undone.' },
      action: 'Delete',
      focusAction: true
    }));
    if (asked) await this.tell(templates ? this.config.deleteTemplate(row.id) : this.config.deleteProfile(row.id), `${templates ? 'Template ' : ''}“${row.name}” deleted.`);
  }

  /** Download (CF-B6): the profile or template, with its name, as a JSON file named after it. */
  private async download(row: IRow, templates: boolean): Promise<void> {
    const read = templates ? await this.config.readTemplate(row.id) : await this.config.readProfile(row.id);
    if (!read.ok) {
      this.toast.show(FAILED.failed!, 0, false, 'problem');
      return;
    }
    const file = `${row.name}.json`;
    const address = URL.createObjectURL(new Blob([JSON.stringify(read.data, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = address;
    link.download = file;
    link.click();
    // Some browsers read the file after the click: the address goes once they have.
    setTimeout(() => URL.revokeObjectURL(address));
    this.toast.show(`${file} downloaded.`, 3000, true, 'confirmation');
  }

  /**
   * Upload (CF-B5, CF-A4): the file the browser's picker gives, in the list shown. KIP says what it is, and asks for its
   * name; one in use is replaced, or both are kept.
   */
  protected async upload(picker: HTMLInputElement): Promise<void> {
    const file = picker.files?.[0];
    picker.value = '';
    if (!file) return;
    let value: unknown = null;
    try {
      value = JSON.parse(await file.text());
    } catch {
      // Not JSON: no KIP configuration.
    }
    const templates = this.showsTemplates();
    const uploaded = examineUpload(value);
    if (uploaded.kind === 'unusable') {
      await firstValueFrom(this.dialogs.openShellDialog({
        title: 'Can’t use this file',
        content: ConfigurationUploadComponent,
        inputs: { file: file.name, refused: REFUSALS[uploaded.reason] },
        action: 'OK',
        noCancel: true,
        focusAction: true
      }));
      return;
    }
    // The names as they are now: a name in use asks Replace or Keep both.
    await (templates ? this.config.refreshTemplates() : this.config.refreshProfiles());
    const list = (templates ? this.config.templates() : this.config.profiles()) ?? [];
    const taken = list.map(({ name }) => name);
    const shown = templates ? this.config.editing()?.name ?? null : this.config.editing() ? null : this.config.profile()?.name ?? null;
    const asked = await firstValueFrom(this.dialogs.openShellDialog<IConfigurationUploadResult>({
      title: templates ? 'Upload template' : 'Upload profile',
      content: ConfigurationUploadComponent,
      inputs: {
        file: file.name,
        kind: uploaded.kind === 'older' ? 'Earlier KIP configuration' : templates ? 'KIP template' : 'KIP profile',
        older: uploaded.kind === 'older',
        name: uploaded.name ?? file.name.replace(/\.json$/i, ''),
        taken,
        noun: templates ? 'template' : 'profile',
        shown,
        hint: templates ? '' : 'The new profile opens once uploaded.'
      },
      action: 'Upload'
    }));
    if (!asked) return;
    // Keep both saves it under a free name, as the engine gives it.
    const saved = asked.choice === 'keep-both' ? uniqueName(asked.name, taken) : asked.name;
    const done = asked.choice === 'replace'
      ? templates ? `Template “${saved}” replaced by the file${sameNameAs(saved, shown) ? ': its dashboards are shown.' : '.'}` : `“${saved}” replaced by the file and opened.`
      : templates ? `Template “${saved}” added.` : `“${saved}” uploaded and opened.`;
    await this.tell(templates ? this.config.uploadTemplate(value, asked.name, asked.choice) : this.config.uploadProfile(value, asked.name, asked.choice), done);
  }

  /** New in the list shown (CF-B3, CF-A3): a profile opens, a template is edited. */
  protected async create(): Promise<void> {
    const templates = this.showsTemplates();
    const named = await this.askName(templates, templates ? 'New template' : 'New profile', 'Create', '', null, this.sources());
    if (!named) return;
    const source = this.sourceOf(named.source);
    await this.tell(templates ? this.config.newTemplate(named.name, source) : this.config.newProfile(named.name, source),
      templates ? `Template “${named.name}” created.` : `“${named.name}” created and opened.`);
  }

  /** What a new one may start from: None, the templates KIP can read (the default one marked), then Demo. */
  private sources(): IConfigurationSourceChoice[] {
    const defaultId = this.config.defaultTemplate()?.sourceId;
    return [
      { value: 'empty', label: 'None' },
      ...(this.config.templates() ?? []).map(({ id, name }) => ({ value: id, label: name, ...(id === defaultId && { hint: 'Default' }) })),
      { value: 'demo', label: 'Demo' }
    ];
  }

  private sourceOf(value: string): TNewSource {
    return value === 'empty' || value === 'demo' ? { kind: value } : { kind: 'template', id: value };
  }

  private askName(templates: boolean, title: string, action: string, name: string, except: string | null, sources: IConfigurationSourceChoice[] | null): Promise<IConfigurationNameResult | false> {
    const list = (templates ? this.config.templates() : this.config.profiles()) ?? [];
    return firstValueFrom(this.dialogs.openShellDialog<IConfigurationNameResult>({
      title,
      content: ConfigurationNameComponent,
      inputs: { name, sources, taken: list.filter(({ id }) => id !== except).map(entry => entry.name) },
      action
    }));
  }

  /** Runs an operation, the actions greyed meanwhile, and says how it ended. */
  private async tell(operation: Promise<TConfigOutcome>, done: string | null): Promise<void> {
    this.busy.set(true);
    try {
      const outcome = await operation;
      if (outcome === 'ok') {
        if (done) this.toast.show(done, 3000, true, 'confirmation');
      } else {
        this.toast.show(FAILED[outcome] ?? FAILED.failed!, 0, false, 'problem');
      }
    } finally {
      this.busy.set(false);
    }
  }
}
