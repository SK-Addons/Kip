import type { Signal } from '@angular/core';
import { patchState, signalStoreFeature, withMethods, withState } from '@ngrx/signals';
import { isEqual } from 'lodash-es';
import type { IConfig } from '../interfaces/app-settings.interfaces';
import type { ISkHttpResult } from '../interfaces/signalk-http.interfaces';
import type { IConfigAccess } from './config-access';
import type { ConfigWriterService } from './config-writer.service';
import { IEntryRef, named, newEntryId, TEMPLATES_KEY } from './config-entries';
import { copiedConfig, profileName, uniqueName } from './config-rules';
import { collectionOperations, configRead, TConfigOutcome, TNewSource, TUploadChoice } from './config-collection';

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
  /** The profiles as last listed. */
  profiles: Signal<IEntryRef[] | null>;
  readProfile(id: string): Promise<ISkHttpResult<IConfig>>;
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
    withState<{ templates: IEntryRef[] | null; defaultTemplate: IDefaultTemplateState | null }>({ templates: null, defaultTemplate: null }),
    withMethods(store => {
      const storage = () => input._writer.templates();
      const readTemplate = async (id: string) => configRead(await storage().read(id));

      /** The default template and whether its source changed since it was set (CF-A6). */
      const readDefaultState = async (): Promise<IDefaultTemplateState | null> => {
        const [config, sourceId] = await Promise.all([storage().readDefault(), storage().readDefaultSource()]);
        if (!config.ok || !config.data) return null;
        const id = sourceId.ok ? sourceId.data : null;
        const source = id ? await readTemplate(id) : null;
        // A source deleted since: the default template stays, from no template.
        return source?.ok ? { sourceId: id, changedSince: !isEqual(source.data, config.data) } : { sourceId: null, changedSince: false };
      };
      const refresh = async (): Promise<boolean> => {
        const [listed, defaultTemplate] = await Promise.all([storage().list(), readDefaultState()]);
        patchState(store, { templates: listed.ok ? listed.data.map(({ id, name }) => ({ id, name: profileName(name) })) : null, defaultTemplate });
        return listed.ok;
      };
      const shared = collectionOperations({ collection: TEMPLATES_KEY, storage, list: store.templates, refresh, read: readTemplate }, readTemplate);
      const mayWrite = (): boolean => input.access().canWriteGlobal;
      const refused = (): Promise<TConfigOutcome> => Promise.resolve('refused');

      /** Saves a whole template, then reads the list again. */
      const save = async (id: string, name: string, config: IConfig): Promise<TConfigOutcome> => {
        const saved = await storage().save(id, named(name, config));
        await refresh();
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
          return typeof config === 'string' ? config : save(newEntryId(TEMPLATES_KEY), name.trim(), config);
        },

        /**
         * Gives a template another name (CF-A2).
         *
         * @param id The template.
         * @param name Its new name.
         * @returns How it ended.
         * @example await config.renameTemplate(id, 'Club');
         */
        renameTemplate(id: string, name: string): Promise<TConfigOutcome> {
          return mayWrite() ? shared.rename(id, name) : refused();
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
         * Deletes a template (CF-A2). The default template stays: it is a copy.
         *
         * @param id The template.
         * @returns How it ended.
         * @example await config.deleteTemplate(id);
         */
        deleteTemplate(id: string): Promise<TConfigOutcome> {
          return mayWrite() ? shared.remove(id) : refused();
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
          return typeof placed === 'string' ? placed : save(placed.id, placed.name, placed.config);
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
          if (!await refresh()) return 'failed';
          const profile = await input.readProfile(profileId);
          if (!profile.ok) return 'failed';
          const name = profileName((input.profiles() ?? []).find(({ id }) => id === profileId)?.name);
          return save(newEntryId(TEMPLATES_KEY), uniqueName(name, shared.names()), copiedConfig(profile.data));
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
