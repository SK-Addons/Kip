import type { IConfig } from '../interfaces/app-settings.interfaces';
import { UUID } from '../utils/uuid.util';

/**
 * How the configurations are kept (`profiles-scenarios.md` §3): named configurations by id, the profiles of a user or
 * device in their own file (or under one key in this browser), the templates in Global's file. Ids are the keys and
 * names are data: renaming moves nothing, and no name is reserved. Signal K reads a path's slashes as dots, so a name
 * could not be a key. What the names mean, and which one a session opens, is the rules' (`config-rules.ts`).
 */

/** The member of a user's or device's file that holds the open profile's id. */
export const ACTIVE_PROFILE_KEY = 'activeProfile';
/** The member of a user's or device's file that holds the profiles, by id. */
export const PROFILES_KEY = 'profiles';
/** The member of Global's file that holds the templates, by id. */
export const TEMPLATES_KEY = 'templates';
/** The member of Global's file that holds the default template (D2). */
export const DEFAULT_TEMPLATE_KEY = 'defaultTemplate';
/** The member of Global's file that holds the id of the template the default template was set from. */
export const DEFAULT_TEMPLATE_SOURCE_KEY = 'defaultTemplateSource';
/** The key of this browser's index of its profiles (S4): the open one, and their ids. */
export const BROWSER_PROFILES_KEY = 'kipProfiles';
/** The start of the key of each profile this browser keeps, followed by its id. */
export const BROWSER_PROFILE_PREFIX = 'kipProfile:';

/** A configuration kept under a name: a profile, or a template. */
export type INamedConfig = IConfig & { name: string };

/** A configuration by a name it had elsewhere: in the file of an older KIP, or upgraded from it. */
export interface INamedSource {
  name: string;
  config: IConfig;
}

/** A named configuration by its id, and its name as it is kept (it may have none). */
export interface IEntryRef {
  id: string;
  name: string | null;
}

/** The two collections of named configurations: the profiles of the session, the templates of Global. */
export type TCollection = typeof PROFILES_KEY | typeof TEMPLATES_KEY;

/** Where a named configuration is: its collection and its id. */
export interface IEntryLocation {
  collection: TCollection;
  id: string;
}

/** The profiles of a user, a device or this browser, as their file holds them. */
export interface IProfilesFile {
  activeProfile?: string;
  profiles?: Record<string, INamedConfig>;
}

/**
 * A new id in a collection: letters, digits and dashes only, safe in a JSON Pointer and in an applicationData path.
 *
 * @param collection The collection.
 * @returns The id, `p-…` for a profile, `t-…` for a template.
 * @example const id = newEntryId('profiles');
 */
export function newEntryId(collection: TCollection): string {
  return `${collection === PROFILES_KEY ? 'p' : 't'}-${UUID.create()}`;
}

/**
 * Where a profile is.
 *
 * @param id The profile.
 * @returns Its location.
 * @example writer.discard(profileAt(id));
 */
export function profileAt(id: string): IEntryLocation {
  return { collection: PROFILES_KEY, id };
}

/**
 * Where a template is.
 *
 * @param id The template.
 * @returns Its location.
 * @example writer.discard(templateAt(id));
 */
export function templateAt(id: string): IEntryLocation {
  return { collection: TEMPLATES_KEY, id };
}

/**
 * Where what KIP shows is: the template being edited, else the open profile.
 *
 * @param editing The template being edited.
 * @param profile The open profile.
 * @returns Its location; null when it is neither, a configuration whose changes are not saved.
 * @example const at = shownAt(store.editing(), store.profile());
 */
export function shownAt(editing: IEntryRef | null, profile: IEntryRef | null): IEntryLocation | null {
  return editing ? templateAt(editing.id) : profile ? profileAt(profile.id) : null;
}

/**
 * Where a named configuration, or a part of it, is in its file, as an applicationData path.
 *
 * @param location The entry.
 * @param path A part inside it, such as `name`; the whole entry when left out.
 * @returns The path.
 * @example entryPath({ collection: 'profiles', id: 'p-1' }, 'name') // 'profiles/p-1/name'
 */
export function entryPath({ collection, id }: IEntryLocation, path = ''): string {
  return [collection, id, path].filter(Boolean).join('/');
}

/**
 * Where a named configuration, or a part of it, is in its file, as a JSON Pointer from the file's top level.
 *
 * @param location The entry.
 * @param pointer A pointer inside it, such as `/app/themeName`; the whole entry when left out.
 * @returns The pointer.
 * @example entryPointer({ collection: 'profiles', id: 'p-1' }, '/dashboards') // '/profiles/p-1/dashboards'
 */
export function entryPointer(location: IEntryLocation, pointer = ''): string {
  return `/${entryPath(location)}${pointer}`;
}

/**
 * A configuration kept under a name: its name, then its settings, theme and dashboards.
 *
 * @param name The name.
 * @param config The configuration.
 * @returns What is kept.
 * @example writer.profiles().save(location, named('Race', config));
 */
export function named(name: string, config: IConfig): INamedConfig {
  return { name, ...configOf(config) };
}

/**
 * The configuration a named configuration holds, without its name.
 *
 * @param entry The named configuration.
 * @returns Its configuration.
 * @example config.load(configOf(profile));
 */
export function configOf(entry: IConfig): IConfig {
  return { app: entry.app ?? null, theme: entry.theme ?? null, dashboards: entry.dashboards };
}
