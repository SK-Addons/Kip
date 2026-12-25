import type { PluginConfigClientService } from './plugin-config-client.service';

/** What the steps of `turnOnPlugins` tell, and how it is stopped. */
export interface TurnOnOptions {
  /** The plugins are enabled: the wait for them to start begins. */
  onEnabled?(): void;
  /** True once the caller is gone: the wait stops. */
  cancelled?(): boolean;
}

/** How the plugins turned out: those that could not be enabled, or whether all started. */
export type TurnOnResult = { failed: string[] } | { started: boolean };

const WAIT_MS = 1000;
const WAIT_TRIES = 10;

/**
 * Enables plugins on the server, then waits, up to about 10 s, for the server to report them on.
 *
 * @param client The client of the server's plugins.
 * @param plugins The ids of the plugins.
 * @param options The step to tell, and when to stop.
 * @returns `failed` with the plugins that could not be enabled; otherwise `started`.
 * @example const result = await turnOnPlugins(pluginConfig, ['signalk-racer'], { onEnabled: () => step.set(1) });
 */
export async function turnOnPlugins(client: PluginConfigClientService, plugins: string[], options: TurnOnOptions = {}): Promise<TurnOnResult> {
  const failed = await client.enablePlugins(plugins);
  if (failed.length) return { failed };
  options.onEnabled?.();
  for (let attempt = 0; attempt < WAIT_TRIES && !options.cancelled?.(); attempt++) {
    const states = await client.getPluginStates();
    if (plugins.every(plugin => states?.get(plugin) === true)) return { started: true };
    await new Promise(resolve => setTimeout(resolve, WAIT_MS));
  }
  return { started: false };
}
