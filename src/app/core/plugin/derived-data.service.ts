import { inject, Service } from '@angular/core';
import type { IPluginApiFailure, ISignalkPlugin } from '../interfaces/signalk-plugin-config.interfaces';
import { AuthenticationService } from '../session/authentication.service';
import { PluginConfigClientService } from './plugin-config-client.service';

const DERIVED_DATA_PLUGIN_ID = 'derived-data';

type TConfiguration = Record<string, unknown>;

/**
 * Whether the Derived Data plugin can give the sun data:
 * - `ready`: it is on. An administrator's session also knows that its sun option is on.
 * - `missing`: the server does not have it, or does not say.
 * - `disabled`: it is off, and this session may not change plugins.
 * - `to-turn-on`: the plugin, its sun option or both are off, and `turnOnSun()` can turn them on.
 * - `failed`: the server did not answer; `message` says why.
 */
export type TSunDataState =
  | { status: 'ready' | 'missing' | 'disabled' }
  | { status: 'to-turn-on'; plugin: ISignalkPlugin; pluginOn: boolean; sunOn: boolean }
  | { status: 'failed'; message: string };

/**
 * The Signal K Derived Data plugin, which works out whether it is day or night from the boat's position: Automatic
 * Night Mode needs it. Checks it and turns it on; what the user is told or asked belongs to the caller.
 */
@Service()
export class DerivedDataService {
  private readonly plugins = inject(PluginConfigClientService);
  private readonly auth = inject(AuthenticationService);

  /**
   * Checks whether the plugin can give the sun data. Only an administrator may read a plugin's configuration; any
   * other session reads the list of plugins, which does not tell about the sun option.
   *
   * @returns What is there, and what is missing.
   * @example if ((await derivedData.checkSun()).status === 'ready') { … }
   */
  public async checkSun(): Promise<TSunDataState> {
    if (!this.auth.isAdmin()) {
      const states = await this.plugins.getPluginStates();
      if (states?.get(DERIVED_DATA_PLUGIN_ID)) return { status: 'ready' };
      return { status: states?.has(DERIVED_DATA_PLUGIN_ID) ? 'disabled' : 'missing' };
    }

    const result = await this.plugins.getPlugin(DERIVED_DATA_PLUGIN_ID);
    if (!result.ok) {
      const { error } = result as IPluginApiFailure;
      return error.reason === 'not-found' ? { status: 'missing' } : { status: 'failed', message: error.message };
    }

    const plugin = result.data;
    const pluginOn = plugin.state.enabled;
    const sunOn = findSunOption(plugin.state.configuration)?.on ?? false;
    return pluginOn && sunOn ? { status: 'ready' } : { status: 'to-turn-on', plugin, pluginOn, sunOn };
  }

  /**
   * Turns on the plugin and its sun option; the rest of its configuration stays as it is.
   *
   * @param plugin The plugin, as `checkSun()` gave it.
   * @returns Null when it is saved, otherwise the reason of the failure.
   * @example const failure = await derivedData.turnOnSun(state.plugin);
   */
  public async turnOnSun(plugin: ISignalkPlugin): Promise<string | null> {
    const { configuration } = plugin.state;
    const result = await this.plugins.savePluginConfig(plugin.id, {
      configuration: withOptionOn(configuration, findSunOption(configuration)?.path ?? ['sun']),
      enabled: true
    });
    return result.ok ? null : (result as IPluginApiFailure).error.message;
  }
}

/**
 * Finds the plugin's sun option, whose name and place depend on its version: an option named `sun` first, then the
 * first one with `sun` in its name, looking into each group as it comes.
 */
function findSunOption(configuration: TConfiguration): { path: string[]; on: boolean } | null {
  const entries = Object.entries(configuration);
  const exact = entries.find(([key, value]) => key.toLowerCase() === 'sun' && typeof value === 'boolean');
  if (exact) return { path: [exact[0]], on: exact[1] === true };

  for (const [key, value] of entries) {
    if (typeof value === 'boolean' && key.toLowerCase().includes('sun')) return { path: [key], on: value };
    const nested = isGroup(value) ? findSunOption(value) : null;
    if (nested) return { path: [key, ...nested.path], on: nested.on };
  }
  return null;
}

/** A copy of the configuration with one option on. */
function withOptionOn(configuration: TConfiguration, [key, ...rest]: string[]): TConfiguration {
  return { ...configuration, [key]: rest.length ? withOptionOn(configuration[key] as TConfiguration, rest) : true };
}

function isGroup(value: unknown): value is TConfiguration {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
