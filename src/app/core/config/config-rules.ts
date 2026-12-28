import type { IConfig } from '../interfaces/app-settings.interfaces';
import { defaultConfig } from '../../../default-config/config.blank.const';
import { DemoAppConfig, DemoDashboardsConfig, DemoThemeConfig } from '../../../default-config/config.demo.const';
import { UUID } from '../utils/uuid.util';
import type { TConfigStorage } from './config-access';
import { configOf, INamedConfig, INamedSource, named, newEntryId, PROFILES_KEY } from './config-entries';
import { LATEST_CONFIG_VERSION, TOO_OLD_REASON, whyRefused } from './config-file';
import { withNewWidgetIds } from './config-dashboards';

/**
 * The rules of the profiles and templates (`profiles-scenarios.md`): what a configuration starts from, what the names
 * mean, what Start fresh and the upgrade make. Pure functions: `ConfigService` applies them, and the storage knows
 * none of them.
 */

/** The name of the profile KIP makes for a user, a device or this browser that has none (a first start, Start fresh). */
export const DEFAULT_PROFILE_NAME = 'My profile';

/** Why a name cannot be given (CF-S2). */
export type TNameProblem = 'required' | 'taken';

/**
 * The configuration a session starts from (D7, CF-G7): the default template, else KIP's blank configuration.
 *
 * @param template The default template, as `readDefaultTemplate()` read it; null when there is none.
 * @returns A configuration of its own (a copy). It may have no dashboard: the store shows the blank one then.
 * @example const start = startingConfig(await readDefaultTemplate(readers.templates));
 */
export function startingConfig(template: IConfig | null): IConfig {
  return structuredClone(template ?? defaultConfig);
}

/**
 * Whether a session starts from the default template (D7): on the server, and in a browser that may read Global
 * without an account (C4). Signed out on a server without security (C1), there is none to read.
 *
 * @param storage Where the session keeps its configuration.
 * @param anonymous The session has no account on a server with security.
 * @returns True when it reads the default template.
 * @example const start = startingConfig(readsDefaultTemplate(storage, anonymous) ? template : null);
 */
export function readsDefaultTemplate(storage: TConfigStorage, anonymous: boolean): boolean {
  return storage !== 'browser' || anonymous;
}

/**
 * KIP's sample dashboards, as a starting point (CF-B3).
 *
 * @returns A configuration of its own.
 * @example const demo = demoConfig();
 */
export function demoConfig(): IConfig {
  return structuredClone({ app: DemoAppConfig, theme: DemoThemeConfig, dashboards: DemoDashboardsConfig });
}

/**
 * A configuration made from another one, as a new profile or template is (New, Duplicate, Save as template, Keep
 * both): its dashboards and widgets get new ids, so that the copy shares no dataset or history series with its source.
 *
 * @param source The configuration it is made from.
 * @returns A configuration of its own.
 * @example const entry = named('Race copy', copiedConfig(profile));
 */
export function copiedConfig(source: IConfig): IConfig {
  const copy = structuredClone(source);
  const dashboards = Array.isArray(copy.dashboards)
    ? copy.dashboards.map(dashboard => ({ ...dashboard, id: UUID.create(), configuration: withNewWidgetIds(dashboard.configuration ?? []) }))
    : copy.dashboards;
  return { ...copy, dashboards };
}

/**
 * Start fresh (CF-G7): the profiles are replaced by one, "My profile", made from the starting configuration.
 *
 * @param start The starting configuration (`startingConfig()`).
 * @returns The one profile, and its id, which opens.
 * @example const { id, entries } = freshProfiles(start); await writer.profiles().replaceAll(entries, id);
 */
export function freshProfiles(start: IConfig): { id: string; entries: [string, INamedConfig][] } {
  const id = newEntryId(PROFILES_KEY);
  return { id, entries: [[id, named(DEFAULT_PROFILE_NAME, start)]] };
}

/**
 * A profile's or template's name as the user sees it: trimmed, else the name of a profile that has none (§3).
 *
 * @param name The name given or read.
 * @returns The name to show and keep.
 * @example profileName('  ') // 'My profile'
 */
export function profileName(name: unknown): string {
  return typeof name === 'string' && name.trim() ? name.trim() : DEFAULT_PROFILE_NAME;
}

/**
 * Whether two names are the same name (§3): case and the spaces at the ends do not count.
 *
 * @param a A name.
 * @param b Another name.
 * @returns True when they are the same name.
 * @example sameName('Race ', 'race') // true
 */
export function sameName(a: string, b: string): boolean {
  return a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();
}

/**
 * What is wrong with a name given for a new or renamed entry (CF-S2).
 *
 * @param name The name given.
 * @param taken The names of the list, without the one renamed.
 * @returns The problem, or null when the name can be given.
 * @example nameProblem('race', ['Race']) // 'taken'
 */
export function nameProblem(name: string, taken: readonly string[]): TNameProblem | null {
  if (!name.trim()) return 'required';
  return taken.some(other => sameName(other, name)) ? 'taken' : null;
}

/**
 * A name not in use yet: the name itself, else the name followed by the first free number from 2 (CF-B5 Keep both).
 *
 * @param name The name wanted.
 * @param taken The names in use.
 * @returns A free name.
 * @example uniqueName('Race', ['Race']) // 'Race 2'
 */
export function uniqueName(name: string, taken: readonly string[]): string {
  const wanted = name.trim();
  const inUse = (candidate: string): boolean => taken.some(other => sameName(other, candidate));
  if (!inUse(wanted)) return wanted;
  let number = 2;
  while (inUse(`${wanted} ${number}`)) number++;
  return `${wanted} ${number}`;
}

/**
 * Names not in use yet, for several at once: each one free of the names in use and of those before it.
 *
 * @param names The names wanted.
 * @param taken The names in use.
 * @returns The free names, in the same order.
 * @example uniqueNames(['Race', 'race'], []) // ['Race', 'race 2']
 */
export function uniqueNames(names: readonly string[], taken: readonly string[] = []): string[] {
  const inUse = [...taken];
  return names.map(name => {
    const free = uniqueName(name, inUse);
    inUse.push(free);
    return free;
  });
}

/**
 * The name of a duplicate (CF-B2): "<name> copy", made free.
 *
 * @param name The name of what is duplicated.
 * @param taken The names in use.
 * @returns The duplicate's name.
 * @example duplicateName('Race', ['Race', 'Race copy']) // 'Race copy 2'
 */
export function duplicateName(name: string, taken: readonly string[]): string {
  return uniqueName(`${profileName(name)} copy`, taken);
}

/** Why KIP cannot use a file uploaded: it comes from a newer KIP, from one too old, or from no KIP. */
export type TUploadRefusal = 'newer' | 'too-old' | 'not-kip';

/**
 * What a file uploaded is (CF-B5, CF-U2): a configuration of this KIP, one of KIP 3 or 4 that the engine upgrades, or
 * one KIP cannot use. `name`: the one a downloaded profile or template carries, when it has one.
 */
export type TUploaded =
  | { kind: 'current' | 'older'; config: IConfig; name: string | null }
  | { kind: 'unusable'; why: string; reason: TUploadRefusal };

/**
 * Says what a file uploaded is (CF-B5).
 *
 * @param value The file's content, parsed.
 * @returns What it is.
 * @example const uploaded = examineUpload(JSON.parse(text)); if (uploaded.kind === 'unusable') tell(uploaded.why);
 */
export function examineUpload(value: unknown): TUploaded {
  const why = whyRefused(value);
  const version = (value as Partial<IConfig> | null)?.app?.configVersion;
  if (why) {
    const reason: TUploadRefusal = why === TOO_OLD_REASON ? 'too-old' : typeof version === 'number' && version > LATEST_CONFIG_VERSION ? 'newer' : 'not-kip';
    return { kind: 'unusable', why, reason };
  }
  const name = (value as Partial<INamedConfig>).name;
  return {
    kind: (value as IConfig).app?.configVersion === LATEST_CONFIG_VERSION ? 'current' : 'older',
    config: configOf(value as IConfig),
    name: typeof name === 'string' && name.trim() ? name.trim() : null
  };
}

/**
 * The profiles the upgrade makes from the user's or device's configurations of KIP 3 or 4 (CF-U1): the one in use
 * becomes the open profile, "My profile"; the other named ones become profiles under their names, with dashboard and
 * widget ids of their own.
 *
 * @param upgraded The configurations, upgraded.
 * @param inUse The name of the one in use (KIP 4's `default`).
 * @returns The profiles, and the id of the one that opens; null when there were none.
 * @example const made = upgradedProfiles(upgraded, 'default');
 */
export function upgradedProfiles(upgraded: readonly INamedSource[], inUse: string): { id: string; entries: [string, INamedConfig][] } | null {
  if (upgraded.length === 0) return null;
  // The one in use first: it keeps "My profile", the others give way.
  const ordered = [...upgraded].sort((a, b) => Number(b.name === inUse) - Number(a.name === inUse));
  const names = uniqueNames(ordered.map(({ name }, index) => index === 0 && name === inUse ? DEFAULT_PROFILE_NAME : profileName(name)));
  // The one that opens keeps its ids, and its history. The others are mostly backups of it: ids of their own, so that
  // they share no history with it.
  const entries = ordered.map(({ config }, index): [string, INamedConfig] =>
    [newEntryId(PROFILES_KEY), named(names[index], index === 0 ? config : copiedConfig(config))]);
  return { id: entries[0][0], entries };
}

/**
 * The templates the upgrade makes from Global's configurations of KIP 3 or 4 (CF-U1), under their names, made free of
 * the templates already there.
 *
 * @param upgraded The configurations, upgraded.
 * @param taken The names of the templates already there.
 * @returns The templates, by new id.
 * @example const templates = upgradedTemplates(upgraded, []);
 */
export function upgradedTemplates(upgraded: readonly INamedSource[], taken: readonly string[]): [string, INamedConfig][] {
  const names = uniqueNames(upgraded.map(({ name }) => profileName(name)), taken);
  return upgraded.map(({ config }, index) => [newEntryId('templates'), named(names[index], config)]);
}

/** What can be done with a profile or a template (CF-B2, CF-A2), in their order: a second group from `save-as-template`. */
export type TEntryAction = 'open' | 'edit' | 'rename' | 'duplicate' | 'delete' | 'save-as-template' | 'set-default' | 'update-default'
  | 'remove-default' | 'download';

/** A profile as its actions depend on it. */
export interface IProfileState {
  /** The open one, which is never deleted (the one left in the template mode too). */
  open: boolean;
  /** The open one, shown: Open has nothing to do. */
  shown: boolean;
  /** The session is an admin's: a profile can be saved as a template. */
  admin: boolean;
}

/** A template as its actions depend on it. */
export interface ITemplateState {
  /** The one being edited: not edited again, nor deleted. */
  editing: boolean;
  /** The default template was set from it. */
  isDefault: boolean;
  /** It changed since the default template was set from it. */
  changedSince: boolean;
}

/**
 * The actions of a profile (CF-B2): the open one has no Open and no Delete; Download is always last.
 *
 * @param state The profile.
 * @returns Its actions, in their order.
 * @example profileActions({ open: true, shown: true, admin: false }) // ['rename', 'duplicate', 'download']
 */
export function profileActions({ open, shown, admin }: IProfileState): TEntryAction[] {
  return [
    ...(shown ? [] : ['open' as const]), 'rename', 'duplicate', ...(open ? [] : ['delete' as const]),
    ...(admin ? ['save-as-template' as const] : []), 'download'
  ];
}

/**
 * The actions of a template (CF-A2, CF-A6): the one being edited has no Edit and no Delete; the default template's
 * source offers to update it once it changed, and to remove it.
 *
 * @param state The template.
 * @returns Its actions, in their order.
 * @example templateActions({ editing: false, isDefault: false, changedSince: false })
 */
export function templateActions({ editing, isDefault, changedSince }: ITemplateState): TEntryAction[] {
  return [
    ...(editing ? [] : ['edit' as const]), 'rename', 'duplicate', ...(editing ? [] : ['delete' as const]),
    ...(!isDefault ? ['set-default' as const] : changedSince ? ['update-default' as const] : []),
    ...(isDefault ? ['remove-default' as const] : []), 'download'
  ];
}
