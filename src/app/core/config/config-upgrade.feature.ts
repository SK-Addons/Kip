import type { Signal } from '@angular/core';
import { signalStoreFeature, withMethods } from '@ngrx/signals';
import type { IConfig } from '../interfaces/app-settings.interfaces';
import type { IConfigAccess } from './config-access';
import type { ConfigWriterService } from './config-writer.service';
import { IEntryRef, named } from './config-entries';
import { isAutoUpgradable, isKipConfiguration, NOT_A_CONFIGURATION_MESSAGE, SHARED_CONFIG_NAME, whyUnusable } from './config-file';
import { IPreviousConfig, readPreviousConfigs, readPreviousNames, TConfigLoad } from './config-loader';
import { IUpgradedConfig, profileName, sameName, upgradedProfiles, upgradedTemplates } from './config-rules';
import type { TConfigOutcome } from './config-collection';
import { upgradeConfig } from './upgrade/upgrade-config.util';

/** What the upgrade takes from the rest of `ConfigService`. */
export interface IUpgradeInput {
  _writer: ConfigWriterService;
  access: Signal<IConfigAccess>;
  /** The configuration as loaded: the older one, waiting for its upgrade. */
  document: Signal<IConfig | null>;
  profile: Signal<IEntryRef | null>;
  _show(document: IConfig, profile: IEntryRef): void;
  loadReplaced(): Promise<TConfigLoad>;
  refreshTemplates(): Promise<boolean>;
}

/** How the upgrade of the user's or device's configuration ended, and the one they used, as it was (for the device's name). */
export interface IOwnUpgrade {
  outcome: TConfigOutcome;
  inUse: IConfig | null;
}

/** Tells what each step of the upgrade did, for its screen. */
export type TUpgradeLog = (message: string) => void;

/**
 * The upgrade from KIP 3 and 4 in `ConfigService` (CF-U1, E9). The older file, or the keys this browser kept, stay as
 * they were: they are the copy to send when an upgrade goes wrong.
 *
 * @param input What it takes from the rest of the store.
 * @returns The feature, for `withFeature()`.
 * @example signalStore(…, withFeature(store => withUpgrade(store)))
 */
export function withUpgrade(input: IUpgradeInput) {
  return signalStoreFeature(
    withMethods(() => {
      const older = () => input._writer.readers().older;

      /** The configurations upgraded; one KIP cannot upgrade is left out, and told. */
      const upgradeAll = (previous: readonly IPreviousConfig[], log: TUpgradeLog): IUpgradedConfig[] => previous.flatMap(({ name, config }) => {
        const version = config?.app?.configVersion;
        if (!isAutoUpgradable(version)) {
          log(`[Upgrade] ${name}: version ${version} cannot be upgraded. Skipped.`);
          return [];
        }
        try {
          log(`[Upgrade] ${name}…`);
          const upgraded = upgradeConfig(config, log);
          // As replaceDocument() checks: KIP never saves what it would refuse at its next start (R4).
          const why = isKipConfiguration(upgraded) ? whyUnusable(upgraded) : NOT_A_CONFIGURATION_MESSAGE;
          if (why) {
            log(`[Upgrade] ${name} could not be upgraded: ${why}`);
            return [];
          }
          return [{ name, config: upgraded }];
        } catch (error) {
          log(`[Upgrade] ${name} could not be upgraded: ${(error as Error).message}`);
          return [];
        }
      });

      /** Saves the upgraded profiles in place of the session's, opens the one in use, and shows it. */
      const replaceProfiles = async (upgraded: readonly IUpgradedConfig[]): Promise<TConfigOutcome> => {
        const made = upgradedProfiles(upgraded, SHARED_CONFIG_NAME);
        if (!made) return 'not-found';
        if (!(await input._writer.profiles().replaceAll(made.entries, made.id)).ok) return 'failed';
        const [, open] = made.entries[0];
        input._show({ app: open.app, theme: open.theme, dashboards: open.dashboards }, { id: made.id, name: open.name });
        return 'ok';
      };

      /**
       * Global's configurations of KIP 3 or 4 not made templates yet, one of the same name already was (CF-U1), and the
       * names of the templates; null when they cannot be read.
       */
      const templatesLeft = async (): Promise<{ left: string[]; taken: string[] } | null> => {
        const [names, templates] = await Promise.all([readPreviousNames(older(), 'global'), input._writer.templates().list()]);
        if (!names.ok || !templates.ok) return null;
        const taken = templates.data.map(({ name }) => profileName(name));
        return { left: names.data.filter(name => !taken.some(other => sameName(other, name))), taken };
      };

      return {
        /**
         * Upgrades the user's or device's configuration (CF-U1). On the server, every configuration of the older file
         * becomes a profile, the one in use "My profile", which opens; in this browser, the one it kept. They replace
         * the session's profiles, unless another device of the same account upgraded them first.
         *
         * @param log Told what each step did.
         * @returns How it ended, and the configuration in use as it was.
         * @example const { outcome, inUse } = await config.upgradeOwn(message => messages.push(message));
         */
        async upgradeOwn(log: TUpgradeLog): Promise<IOwnUpgrade> {
          const document = input.document();
          if (!input.access().canReplace || !document) return { outcome: 'refused', inUse: null };
          const open = input.profile();
          // A profile of an older version: upgraded where it is.
          if (open) {
            const upgraded = upgradeAll([{ name: profileName(open.name), config: document }], log);
            if (upgraded.length === 0) return { outcome: 'unusable', inUse: null };
            const saved = await input._writer.profiles().saveOpen(open.id, named(profileName(open.name), upgraded[0].config));
            if (!saved.ok) return { outcome: 'failed', inUse: null };
            input._show(upgraded[0].config, open);
            return { outcome: 'ok', inUse: document };
          }
          const profiles = await input._writer.profiles().list();
          if (!profiles.ok) return { outcome: 'failed', inUse: null };
          if (profiles.data.length > 0) {
            // Another device of the same account, or another tab, was faster: this one takes its profiles.
            log('[Upgrade] Your configuration was already upgraded elsewhere.');
            return { outcome: (await input.loadReplaced()).kind === 'loaded' ? 'ok' : 'failed', inUse: null };
          }
          if (input.access().storage === 'browser') {
            const upgraded = upgradeAll([{ name: SHARED_CONFIG_NAME, config: document }], log);
            return { outcome: upgraded.length ? await replaceProfiles(upgraded) : 'unusable', inUse: document };
          }
          const previous = await readPreviousConfigs(older(), 'user');
          if (!previous.ok) return { outcome: 'failed', inUse: null };
          const inUse = previous.data.find(({ name }) => name === SHARED_CONFIG_NAME)?.config ?? null;
          return { outcome: await replaceProfiles(upgradeAll(previous.data, log)), inUse };
        },

        /**
         * The names of Global's configurations of KIP 3 or 4 that the upgrade would make templates, for an admin's
         * question (CF-U1): none when they all were already.
         *
         * @returns The names; none when the session may not write Global; null when they cannot be read now.
         * @example if ((await config.templatesToUpgrade())?.length) askAboutGlobal();
         */
        async templatesToUpgrade(): Promise<string[] | null> {
          return input.access().canWriteGlobal ? (await templatesLeft())?.left ?? null : [];
        },

        /**
         * Makes templates of Global's configurations of KIP 3 or 4 (CF-U1), under their names; one already made a
         * template is left out, so that an upgrade tried again adds nothing twice.
         *
         * @param log Told what each step did.
         * @returns How it ended.
         * @example await config.upgradeTemplates(message => messages.push(message));
         */
        async upgradeTemplates(log: TUpgradeLog): Promise<TConfigOutcome> {
          if (!input.access().canWriteGlobal) return 'refused';
          const found = await templatesLeft();
          if (!found) return 'failed';
          const previous = await readPreviousConfigs(older(), 'global', found.left);
          if (!previous.ok) return 'failed';
          let outcome: TConfigOutcome = 'ok';
          for (const [id, entry] of upgradedTemplates(upgradeAll(previous.data, log), found.taken)) {
            if (!(await input._writer.templates().save(id, entry)).ok) outcome = 'failed';
          }
          await input.refreshTemplates();
          return outcome;
        }
      };
    })
  );
}
