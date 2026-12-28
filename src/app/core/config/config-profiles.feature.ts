import type { Signal } from '@angular/core';
import { patchState, signalStoreFeature, withMethods, withState } from '@ngrx/signals';
import type { IConfig } from '../interfaces/app-settings.interfaces';
import type { ISkHttpResult } from '../interfaces/signalk-http.interfaces';
import type { IConfigAccess } from './config-access';
import type { ConfigWriterService } from './config-writer.service';
import { IEntryRef, INamedConfig, named, newEntryId, PROFILES_KEY } from './config-entries';
import { profileActions, profileName } from './config-rules';
import type { TConfigLoad } from './config-loader';
import { collectionOperations, configRead, IShownEntry, shownEntries, TConfigOutcome, TNewSource, TUploadChoice } from './config-collection';

/** What the profiles take from the rest of `ConfigService`. */
export interface IProfilesInput {
  _writer: ConfigWriterService;
  access: Signal<IConfigAccess>;
  currentDocument: Signal<IConfig>;
  /** The open profile. */
  profile: Signal<IEntryRef | null>;
  /** Shows a configuration saved in place of the one shown. */
  _show(document: IConfig, profile: IEntryRef): void;
  /** Gives the open profile its new name. */
  _renamed(name: string): void;
  /** The template being edited (CF-A1). */
  editing: Signal<IEntryRef | null>;
  /** Ends the template mode: the open profile comes back. */
  doneEditing(): Promise<TConfigLoad | null>;
}

/**
 * The session's profiles in `ConfigService` (`profiles-scenarios.md` §5): their list, and the operations on them.
 * Each one saves at once (CF-P2) and says how it ended; the open one shows its dashboards without reloading KIP.
 *
 * @param input What it takes from the rest of the store.
 * @returns The feature, for `withFeature()`.
 * @example signalStore(…, withFeature(store => withProfiles(store)))
 */
export function withProfiles(input: IProfilesInput) {
  return signalStoreFeature(
    withState<{ profiles: IShownEntry[] | null }>({ profiles: null }),
    withMethods(store => {
      const storage = () => input._writer.profiles();
      const isOpen = (id: string): boolean => input.profile()?.id === id;
      /** The open profile is what KIP shows, out of the template mode: what waits to be saved included. */
      const isShown = (id: string): boolean => isOpen(id) && !input.editing();
      const refresh = async (): Promise<boolean> => {
        const listed = await storage().list();
        patchState(store, { profiles: shownEntries(listed) });
        return listed.ok;
      };
      const shared = collectionOperations({
        collection: PROFILES_KEY,
        storage,
        list: store.profiles,
        refresh,
        // The open one as it shows: what waits to be saved included.
        read: async id => isShown(id) ? { ok: true, statusCode: 200, data: input.currentDocument() } : configRead(await storage().read(id))
      }, async id => configRead(await input._writer.templates().read(id)));
      const mayManage = (): boolean => input.access().canReplace;

      /** Saves a whole profile, opens it, and shows it; what waited for the one open is sent first (CF-B4). */
      const saveAndOpen = async (id: string, name: string, document: IConfig): Promise<TConfigOutcome> => {
        await input._writer.flushNow();
        const saved = await storage().saveOpen(id, named(name, document));
        // On the server, it may be saved and not opened: the list shows it as it is.
        await refresh();
        if (!saved.ok) return 'failed';
        input._show(document, { id, name });
        return 'ok';
      };

      return {
        /**
         * Reads the list of the profiles again (CF-G4: each time the tab opens).
         *
         * @returns False when it cannot be read; `profiles()` is then null.
         * @example await config.refreshProfiles();
         */
        refreshProfiles: refresh,

        /**
         * Opens a profile (CF-B4): KIP shows its dashboards without reloading. What waited for the profile open is
         * saved first.
         *
         * @param id The profile.
         * @returns How it ended.
         * @example await config.openProfile(id);
         */
        async openProfile(id: string): Promise<TConfigOutcome> {
          if (!mayManage()) return 'refused';
          if (isOpen(id)) {
            // Opening the admin's profile ends the template mode (CF-A1).
            if (input.editing() && (await input.doneEditing())?.kind !== 'loaded') return 'failed';
            return 'ok';
          }
          await input._writer.flushNow();
          const read = await storage().read(id);
          if (!read.ok) return shared.failed(id);
          const document = configRead(read);
          if (!document.ok || shared.unusable(document.data)) return 'unusable';
          if (!(await storage().open(id)).ok) return shared.failed(id);
          input._show(document.data, { id, name: profileName(read.data.name) });
          return 'ok';
        },

        /**
         * Makes a profile and opens it (CF-B3).
         *
         * @param name Its name.
         * @param source What it starts from.
         * @returns How it ended.
         * @example await config.newProfile('Race', { kind: 'template', id });
         */
        async newProfile(name: string, source: TNewSource): Promise<TConfigOutcome> {
          if (!mayManage()) return 'refused';
          const problem = await shared.checkName(name);
          if (problem) return problem;
          const document = await shared.sourceConfig(source);
          return typeof document === 'string' ? document : saveAndOpen(newEntryId(PROFILES_KEY), name.trim(), document);
        },

        /**
         * Gives a profile another name (CF-B2).
         *
         * @param id The profile.
         * @param name Its new name.
         * @returns How it ended.
         * @example await config.renameProfile(id, 'Race');
         */
        async renameProfile(id: string, name: string): Promise<TConfigOutcome> {
          if (!mayManage()) return 'refused';
          const outcome = await shared.rename(id, name);
          if (outcome === 'ok' && isOpen(id)) input._renamed(name.trim());
          return outcome;
        },

        /**
         * Adds "<name> copy" of a profile, without opening it (CF-B2).
         *
         * @param id The profile.
         * @returns How it ended.
         * @example await config.duplicateProfile(id);
         */
        duplicateProfile(id: string): Promise<TConfigOutcome> {
          return mayManage() ? shared.duplicate(id) : Promise.resolve('refused');
        },

        /**
         * Deletes a profile (CF-B2). The open one cannot be.
         *
         * @param id The profile.
         * @returns How it ended.
         * @example await config.deleteProfile(id);
         */
        deleteProfile(id: string): Promise<TConfigOutcome> {
          const allowed = profileActions({ open: isOpen(id), shown: isShown(id), admin: false }).includes('delete');
          return mayManage() && allowed ? shared.remove(id) : Promise.resolve('refused');
        },

        /**
         * Makes a profile from a file and opens it (CF-B5); an older configuration is upgraded first (CF-U2).
         *
         * @param value The file's content, parsed.
         * @param name The name to give it.
         * @param choice When the name is in use: replace that profile, or keep both.
         * @returns How it ended: `name-taken` asks for the choice.
         * @example if (await config.uploadProfile(json, 'Race') === 'name-taken') askReplaceOrKeepBoth();
         */
        async uploadProfile(value: unknown, name: string, choice?: TUploadChoice): Promise<TConfigOutcome> {
          if (!mayManage()) return 'refused';
          const placed = await shared.placeUpload(value, name, choice);
          return typeof placed === 'string' ? placed : saveAndOpen(placed.id, placed.name, placed.config);
        },

        /**
         * A profile as it is now, with its name, for Download (CF-B6) and Save as template: the open one as it shows.
         *
         * @param id The profile.
         * @returns It, or the failure.
         * @example const profile = await config.readProfile(id);
         */
        async readProfile(id: string): Promise<ISkHttpResult<INamedConfig>> {
          const open = input.profile();
          if (open && isShown(id)) return { ok: true, statusCode: 200, data: named(profileName(open.name), input.currentDocument()) };
          const read = await storage().read(id);
          const document = configRead(read);
          if (!read.ok || !document.ok) return document.ok ? read as ISkHttpResult<never> : document;
          return { ok: true, statusCode: 200, data: named(profileName(read.data.name), document.data) };
        }
      };
    })
  );
}
