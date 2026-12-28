import type { IConfig } from '../interfaces/app-settings.interfaces';
import type { ISkHttpResult } from '../interfaces/signalk-http.interfaces';
import { configOf, IEntryRef, named, TCollection, newEntryId } from './config-entries';
import type { ICollection } from './config-targets';
import { copiedConfig, demoConfig, duplicateName, examineUpload, nameProblem, profileName, sameName, startingConfig, uniqueName } from './config-rules';
import { isPlainObject } from 'lodash-es';
import { upgradeConfig } from './upgrade/upgrade-config.util';
import { LATEST_CONFIG_VERSION, whyRefused, whyUnusable } from './config-file';

/**
 * What the store does the same way for the profiles and the templates: names checked against a list read again,
 * copies with new ids, uploads examined and upgraded. `ConfigService`'s features (`withProfiles()`, `withTemplates()`)
 * add what differs: the open profile, the default template.
 */

/**
 * How an operation on the profiles or templates ended. `name-required`, `name-taken`: the name given cannot be.
 * `not-found`: the entry, or the template it starts from, is gone (deleted elsewhere, CF-G4); the entry's list was read
 * again. `unusable`: what was given is no configuration KIP can use. `refused`: the session may not do it. `failed`: it
 * could not be saved or read; the list was read again, as it may have changed.
 */
export type TConfigOutcome = 'ok' | 'name-required' | 'name-taken' | 'not-found' | 'unusable' | 'refused' | 'failed';

/** What a new profile or template is made from (CF-B3): KIP's blank configuration, the demo, or a template. */
export type TNewSource = { kind: 'empty' } | { kind: 'demo' } | { kind: 'template'; id: string };

/** What to do with an upload whose name is in use (CF-B5): replace that one, or keep both under a free name. */
export type TUploadChoice = 'replace' | 'keep-both';

/** An entry of a list as the store shows it: its id, and its name as the user sees it (`profileName()`). */
export interface IShownEntry {
  id: string;
  name: string;
}

/**
 * A list read, as the store shows it.
 *
 * @param listed What the storage listed.
 * @returns The entries with their names as the user sees them; null when the list could not be read.
 * @example patchState(store, { profiles: shownEntries(await storage().list()) });
 */
export function shownEntries(listed: ISkHttpResult<IEntryRef[]>): IShownEntry[] | null {
  return listed.ok ? listed.data.map(({ id, name }) => ({ id, name: profileName(name) })) : null;
}

/** A collection, with what the store holds of it. */
export interface ICollectionContext {
  collection: TCollection;
  storage: () => Omit<ICollection, 'write'>;
  /** The list as last read. */
  list: () => IShownEntry[] | null;
  /** Reads the list again; false when it cannot be read. */
  refresh: () => Promise<boolean>;
  /** The configuration of an entry, as it is now. */
  read: (id: string) => Promise<ISkHttpResult<IConfig>>;
}

/** An entry made, or chosen, for an upload or a new one: where it goes and what it holds. */
export interface IPlacedEntry {
  id: string;
  name: string;
  config: IConfig;
}

/**
 * The operations shared by the profiles and the templates.
 *
 * @param context The collection.
 * @param readTemplate Reads a template, for a new one made from it.
 * @returns The operations.
 * @example const shared = collectionOperations(context, id => writer.templates().read(id));
 */
export function collectionOperations(context: ICollectionContext, readTemplate: (id: string) => Promise<ISkHttpResult<IConfig>>) {
  const names = (except?: string): string[] => (context.list() ?? []).filter(({ id }) => id !== except).map(({ name }) => name);

  /** After a failed write: `not-found` when the entry is no longer in the list, read again. */
  const failed = async (id: string): Promise<TConfigOutcome> => {
    await context.refresh();
    return context.list()?.some(entry => entry.id === id) === false ? 'not-found' : 'failed';
  };

  /** A write done: the list is read again, and a failure says whether the entry is gone. */
  const written = async (result: ISkHttpResult<unknown>, id: string): Promise<TConfigOutcome> => {
    if (!result.ok) return failed(id);
    await context.refresh();
    return 'ok';
  };

  /** Checks a name against the list read again. */
  const checkName = async (name: string, except?: string): Promise<TConfigOutcome | null> => {
    if (!await context.refresh()) return 'failed';
    const problem = nameProblem(name, names(except));
    return problem === 'required' ? 'name-required' : problem === 'taken' ? 'name-taken' : null;
  };

  return {
    names,
    failed,
    checkName,
    read: context.read,

    /** Whether KIP cannot take a configuration read (R4), as at startup: it is not opened, and nothing is made from it. */
    unusable(config: IConfig): boolean {
      return whyUnusable(config) !== null;
    },

    /** What a new entry starts from (CF-B3), as a copy of its own; else why it cannot be made. */
    async sourceConfig(source: TNewSource): Promise<IConfig | TConfigOutcome> {
      if (source.kind === 'empty') return startingConfig(null);
      if (source.kind === 'demo') return copiedConfig(demoConfig());
      const template = await readTemplate(source.id);
      if (!template.ok) return template.error.statusCode === 404 ? 'not-found' : 'failed';
      return whyUnusable(template.data) ? 'unusable' : copiedConfig(template.data);
    },

    /**
     * Where an upload goes (CF-B5, CF-A4): a new entry, the one of the same name it replaces, or a new one under a free
     * name. An older configuration is upgraded first (CF-U2).
     */
    async placeUpload(value: unknown, name: string, choice?: TUploadChoice): Promise<IPlacedEntry | TConfigOutcome> {
      const uploaded = examineUpload(value);
      if (uploaded.kind === 'unusable') return 'unusable';
      const config = uploaded.kind === 'older' ? upgraded(uploaded.config) : uploaded.config;
      if (!config) return 'unusable';
      if (!name.trim()) return 'name-required';
      if (!await context.refresh()) return 'failed';
      const taken = (context.list() ?? []).find(entry => sameName(entry.name, name));
      // A new entry is a copy: it shares no history with the one the file came from. Replace keeps the file's ids.
      if (!taken) return { id: newEntryId(context.collection), name: name.trim(), config: copiedConfig(config) };
      if (choice === 'replace') return { id: taken.id, name: taken.name, config };
      if (choice === 'keep-both') return { id: newEntryId(context.collection), name: uniqueName(name, names()), config: copiedConfig(config) };
      return 'name-taken';
    },

    /** Renames an entry (CF-B2, CF-A2). */
    async rename(id: string, name: string): Promise<TConfigOutcome> {
      const problem = await checkName(name, id);
      if (problem) return problem;
      return written(await context.storage().rename(id, name.trim()), id);
    },

    /** Adds "<name> copy" of an entry, with new ids, without opening it (CF-B2, CF-A2). */
    async duplicate(id: string): Promise<TConfigOutcome> {
      const [listed, source] = await Promise.all([context.refresh(), context.read(id)]);
      if (!listed) return 'failed';
      if (!source.ok) return failed(id);
      const original = context.list()?.find(entry => entry.id === id);
      const entry = named(duplicateName(original?.name ?? '', names()), copiedConfig(source.data));
      return written(await context.storage().save(newEntryId(context.collection), entry), id);
    },

    /** Deletes an entry (CF-B2, CF-A2). */
    async remove(id: string): Promise<TConfigOutcome> {
      return written(await context.storage().remove(id), id);
    }
  };
}

/**
 * The configuration of an entry read from the storage.
 *
 * @param result What the storage read.
 * @returns Its configuration, or the failure.
 * @example const config = configRead(await writer.templates().read(id));
 */
export function configRead(result: ISkHttpResult<Parameters<typeof configOf>[0]>): ISkHttpResult<IConfig> {
  if (!result.ok) return result;
  // Kept as something else (edited by hand, or by another program): no configuration to take.
  return isPlainObject(result.data) ? { ...result, data: configOf(result.data) } : { ok: false, error: { reason: 'bad-response', statusCode: result.statusCode, message: 'Not a configuration' } };
}

/** An older configuration upgraded (CF-U2); null when the upgrade cannot convert it into one KIP can take. */
function upgraded(config: IConfig): IConfig | null {
  try {
    const converted = upgradeConfig(config);
    return whyRefused(converted) ? null : converted;
  } catch (error) {
    console.warn('[Config] An uploaded configuration could not be upgraded', error);
    return null;
  }
}

/**
 * A template KIP can edit (CF-A1): one of this version, which KIP takes whole. One of an older version would be
 * upgraded as the admin's profile.
 *
 * @param result What the storage read.
 * @returns Its configuration, or null when it cannot be edited.
 * @example const template = editableTemplate(await writer.templates().read(id));
 */
export function editableTemplate(result: ISkHttpResult<Parameters<typeof configOf>[0]>): IConfig | null {
  const config = configRead(result);
  return config.ok && !whyRefused(config.data) && config.data.app?.configVersion === LATEST_CONFIG_VERSION ? config.data : null;
}
