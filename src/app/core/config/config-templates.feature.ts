import type { Signal } from '@angular/core';
import { patchState, signalStoreFeature, withMethods, withState } from '@ngrx/signals';
import { isEqual } from 'lodash-es';
import type { IConfig } from '../interfaces/app-settings.interfaces';
import type { ISkHttpResult } from '../interfaces/signalk-http.interfaces';
import type { IConfigAccess } from './config-access';
import type { ConfigWriterService } from './config-writer.service';
import { configOf, IEntryRef, INamedConfig, named, newEntryId, TEMPLATES_KEY } from './config-entries';
import { LATEST_CONFIG_VERSION } from './config-file';
import { copiedConfig, profileName, uniqueName } from './config-rules';
import { collectionOperations, configRead, IShownEntry, shownEntries, TConfigOutcome, TNewSource, TUploadChoice } from './config-collection';

/**
 * The default template as the Templates list shows it (CF-A6): the template it was set from, and whether that one
 * changed since. Null when there is no default template.
 */
export interface IDefaultTemplateState {
  sourceId: string | null;
  changedSince: boolean;
}

/** What the templates take from the rest of `ConfigService`. */
export interface ITemplatesInput {
  _writer: ConfigWriterService;
  access: Signal<IConfigAccess>;
  /** A profile as it is now, with its name. */
  readProfile(id: string): Promise<ISkHttpResult<INamedConfig>>;
  /** The template being edited (CF-A1). */
  editing: Signal<IEntryRef | null>;
  /** What KIP shows, as it is now. */
  currentDocument: Signal<IConfig>;
  /** Shows a template to edit in place of the profile. */
  _edit(document: IConfig, template: IEntryRef): void;
  /** Gives the template being edited its new name. */
  _renamedTemplate(id: string, name: string): void;
}

/**
 * Global's templates in `ConfigService` (`profiles-scenarios.md` §5, admin): their list, the default template, and
 * the operations on them. Only an admin writes them (`canWriteGlobal`); anyone who may read Global lists them, for New.
 *
 * @param input What it takes from the rest of the store.
 * @returns The feature, for `withFeature()`.
 * @example signalStore(…, withFeature(store => withTemplates(store)))
 */
export function withTemplates(input: ITemplatesInput) {
  return signalStoreFeature(
    withState<{ templates: IShownEntry[] | null; defaultTemplate: IDefaultTemplateState | null }>({ templates: null, defaultTemplate: null }),
    withMethods(store => {
      const storage = () => input._writer.templates();
      // The one being edited as it shows: what waits to be saved included.
      const readTemplate = async (id: string): Promise<ISkHttpResult<IConfig>> =>
        input.editing()?.id === id ? { ok: true, statusCode: 200, data: input.currentDocument() } : configRead(await storage().read(id));

      /** The default template and whether its source changed since it was set (CF-A6). */
      const readDefaultState = async (): Promise<IDefaultTemplateState | null> => {
        const [config, sourceId] = await Promise.all([storage().readDefault(), storage().readDefaultSource()]);
        if (!config.ok || !config.data) return null;
        const id = sourceId.ok ? sourceId.data : null;
        const source = id ? await readTemplate(id) : null;
        // A source deleted since: the default template stays, from no template.
        return source?.ok ? { sourceId: id, changedSince: !isEqual(source.data, config.data) } : { sourceId: null, changedSince: false };
      };
      /** Reads the list again: what the operations need. The default template's state is read only when it may change. */
      const refreshList = async (): Promise<boolean> => {
        const listed = await storage().list();
        patchState(store, { templates: shownEntries(listed) });
        return listed.ok;
      };
      const refreshDefault = async (): Promise<void> => patchState(store, { defaultTemplate: await readDefaultState() });
      const refresh = async (): Promise<boolean> => (await Promise.all([refreshList(), refreshDefault()]))[0];
      const shared = collectionOperations({ collection: TEMPLATES_KEY, storage, list: store.templates, refresh: refreshList, read: readTemplate }, readTemplate);
      const mayWrite = (): boolean => input.access().canWriteGlobal;
      /** Enters the template mode: what waits for what KIP shows is saved first. */
      const edit = async (id: string, name: string, config: IConfig): Promise<void> => {
        await input._writer.flushNow();
        input._edit(config, { id, name });
      };
      const refused = (): Promise<TConfigOutcome> => Promise.resolve('refused');

      /** Saves a whole template, then reads the list again; the default template's state too, when it is its source. */
      const save = async (id: string, name: string, config: IConfig): Promise<TConfigOutcome> => {
        const saved = await storage().save(id, named(name, config));
        await (store.defaultTemplate()?.sourceId === id ? refresh() : refreshList());
        return saved.ok ? 'ok' : 'failed';
      };

      return {
        /**
         * Reads the templates and the default template again.
         *
         * @returns False when the list cannot be read; `templates()` is then null.
         * @example await config.refreshTemplates();
         */
        refreshTemplates: refresh,

        /**
         * A template, with its name, for Download (CF-B6): the one being edited as it shows.
         *
         * @param id The template.
         * @returns It, or the failure.
         * @example const template = await config.readTemplate(id);
         */
        async readTemplate(id: string): Promise<ISkHttpResult<INamedConfig>> {
          // The one being edited as it shows: what waits to be saved included.
          const editing = input.editing();
          if (editing?.id === id) return { ok: true, statusCode: 200, data: named(profileName(editing.name), input.currentDocument()) };
          const read = await storage().read(id);
          const config = configRead(read);
          if (!read.ok || !config.ok) return config.ok ? read as ISkHttpResult<never> : config;
          return { ok: true, statusCode: 200, data: named(profileName(read.data.name), config.data) };
        },

        /**
         * Makes a template (CF-A3).
         *
         * @param name Its name.
         * @param source What it starts from.
         * @returns How it ended.
         * @example await config.newTemplate('Club', { kind: 'empty' });
         */
        async newTemplate(name: string, source: TNewSource): Promise<TConfigOutcome> {
          if (!mayWrite()) return 'refused';
          const problem = await shared.checkName(name);
          if (problem) return problem;
          const config = await shared.sourceConfig(source);
          if (typeof config === 'string') return config;
          const id = newEntryId(TEMPLATES_KEY);
          const outcome = await save(id, name.trim(), config);
          // Made, the admin edits it (CF-A3).
          if (outcome === 'ok') await edit(id, name.trim(), config);
          return outcome;
        },

        /**
         * Edits a template (CF-A1): KIP shows it in place of the admin's profile, without reloading, and saves every
         * change into it. What waits for the profile is saved first; `doneEditing()` gives the profile back.
         *
         * @param id The template.
         * @returns How it ended.
         * @example await config.editTemplate(id);
         */
        async editTemplate(id: string): Promise<TConfigOutcome> {
          if (!mayWrite()) return 'refused';
          if (input.editing()?.id === id) return 'ok';
          const read = await storage().read(id);
          if (!read.ok) return shared.failed(id);
          const config = configRead(read);
          // One of an older version would be upgraded as the admin's profile: it is not edited.
          if (!config.ok || shared.unusable(config.data) || config.data.app?.configVersion !== LATEST_CONFIG_VERSION) return 'unusable';
          await edit(id, profileName(read.data.name), config.data);
          return 'ok';
        },

        /**
         * Gives a template another name (CF-A2).
         *
         * @param id The template.
         * @param name Its new name.
         * @returns How it ended.
         * @example await config.renameTemplate(id, 'Club');
         */
        async renameTemplate(id: string, name: string): Promise<TConfigOutcome> {
          if (!mayWrite()) return 'refused';
          const outcome = await shared.rename(id, name);
          if (outcome === 'ok') input._renamedTemplate(id, name.trim());
          return outcome;
        },

        /**
         * Adds "<name> copy" of a template (CF-A2).
         *
         * @param id The template.
         * @returns How it ended.
         * @example await config.duplicateTemplate(id);
         */
        duplicateTemplate(id: string): Promise<TConfigOutcome> {
          return mayWrite() ? shared.duplicate(id) : refused();
        },

        /**
         * Deletes a template (CF-A2), and the default template when it was set from it (CF-A6).
         *
         * @param id The template.
         * @returns How it ended.
         * @example await config.deleteTemplate(id);
         */
        async deleteTemplate(id: string): Promise<TConfigOutcome> {
          // The one being edited cannot be (CF-A2).
          if (!mayWrite() || input.editing()?.id === id) return 'refused';
          const isSource = store.defaultTemplate()?.sourceId === id;
          let outcome = await shared.remove(id);
          // The default template goes with the template it was set from: newcomers start empty (CF-A6).
          if (outcome === 'ok' && isSource && !(await storage().removeDefault()).ok) outcome = 'failed';
          if (isSource) await refreshDefault();
          return outcome;
        },

        /**
         * Adds a template from a file (CF-A4), without editing it; an older configuration is upgraded first (CF-U2).
         *
         * @param value The file's content, parsed.
         * @param name The name to give it.
         * @param choice When the name is in use: replace that template, or keep both.
         * @returns How it ended: `name-taken` asks for the choice.
         * @example await config.uploadTemplate(json, 'Club', 'keep-both');
         */
        async uploadTemplate(value: unknown, name: string, choice?: TUploadChoice): Promise<TConfigOutcome> {
          if (!mayWrite()) return 'refused';
          const placed = await shared.placeUpload(value, name, choice);
          if (typeof placed === 'string') return placed;
          const outcome = await save(placed.id, placed.name, placed.config);
          // Replacing the template being edited shows its new dashboards.
          if (outcome === 'ok' && input.editing()?.id === placed.id) input._edit(placed.config, { id: placed.id, name: placed.name });
          return outcome;
        },

        /**
         * Makes a template of a copy of one of the admin's profiles (CF-A5), under its name, made free.
         *
         * @param profileId The profile.
         * @returns How it ended.
         * @example await config.saveAsTemplate(profileId);
         */
        async saveAsTemplate(profileId: string): Promise<TConfigOutcome> {
          if (!mayWrite()) return 'refused';
          const [listed, profile] = await Promise.all([refreshList(), input.readProfile(profileId)]);
          if (!listed || !profile.ok) return 'failed';
          return save(newEntryId(TEMPLATES_KEY), uniqueName(profileName(profile.data.name), shared.names()), copiedConfig(configOf(profile.data)));
        },

        /**
         * Copies a template into the default template, and remembers it as its source (CF-A6): newcomers start from it.
         * Also how the default template is updated from its source.
         *
         * @param id The template.
         * @returns How it ended.
         * @example await config.setDefaultTemplate(id);
         */
        async setDefaultTemplate(id: string): Promise<TConfigOutcome> {
          if (!mayWrite()) return 'refused';
          const template = await readTemplate(id);
          if (!template.ok) return shared.failed(id);
          if (shared.unusable(template.data)) return 'unusable';
          if (!(await storage().setDefault(template.data, id)).ok) return 'failed';
          await refresh();
          return 'ok';
        },

        /**
         * Deletes the default template (CF-A6): newcomers start from KIP's blank configuration.
         *
         * @returns How it ended.
         * @example await config.removeDefaultTemplate();
         */
        async removeDefaultTemplate(): Promise<TConfigOutcome> {
          if (!mayWrite()) return 'refused';
          if (!(await storage().removeDefault()).ok) return 'failed';
          await refresh();
          return 'ok';
        }
      };
    })
  );
}
