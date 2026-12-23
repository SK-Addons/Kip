import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { ISkHttpResult } from '../interfaces/signalk-http.interfaces';
import { skHttpRequest } from '../signalk/signalk-http-request.util';
import { SignalKConnectionService } from '../signalk/signalk-connection.service';

/** A plugin's options, as the server saves them. */
export interface IPluginConfigState {
  configuration: Record<string, unknown>;
  enabled: boolean;
  enableLogging: boolean;
  enableDebug: boolean;
}

/** A plugin installed on the server, with its options. */
export interface ISignalkPlugin {
  id: string;
  state: IPluginConfigState;
}

/** One plugin of `GET /plugins`. No `data`: the server could not read the plugin's options. */
interface IRawPlugin {
  id: string;
  data?: Partial<IPluginConfigState> | null;
}

/**
 * Reads and saves the options of the Signal K server's plugins, through the server's `/plugins` routes, which
 * answer an administrator only. It never installs or removes a plugin, and leaves messages to the caller.
 */
@Injectable({ providedIn: 'root' })
export class PluginConfigClientService {
  private readonly http = inject(HttpClient);
  private readonly connection = inject(SignalKConnectionService);

  /**
   * Which plugins the server has, and whether each is enabled, from `GET /signalk/v2/features`. Unlike a
   * plugin's configuration, which only an administrator may read, every session the server lets read may
   * ask: use it to know whether a plugin is there.
   *
   * @returns Plugin id → enabled, or null when the server cannot be asked.
   * @example const states = await pluginConfig.getPluginStates(); if (states?.get('autopilot')) { … }
   */
  public async getPluginStates(): Promise<Map<string, boolean> | null> {
    const features = await skHttpRequest<{ plugins?: { id?: unknown; enabled?: unknown }[] }>(
      this.http, 'GET', this.toServerUrl('/signalk/v2/features')
    );
    if (!features.ok) return null;
    const states = new Map<string, boolean>();
    for (const plugin of features.data?.plugins ?? []) {
      if (typeof plugin?.id === 'string') states.set(plugin.id, plugin.enabled === true);
    }
    return states;
  }

  /**
   * Reads one plugin with its options.
   *
   * @param pluginId The plugin's id.
   * @returns The plugin; `not-found` when the server does not have it, `bad-response` when the server could not read
   *   its options.
   * @example const result = await pluginConfig.getPlugin('autopilot'); if (result.ok && result.data.state.enabled) { … }
   */
  public async getPlugin(pluginId: string): Promise<ISkHttpResult<ISignalkPlugin>> {
    return pluginIn(await this.listPlugins(), pluginId);
  }

  /**
   * Saves options of a plugin. The server replaces all of them, so those the request does not give are read first and
   * sent back; when they cannot be read, nothing is saved.
   *
   * @param pluginId The plugin's id.
   * @param request The options to change. The keys of `configuration` are merged at its first level.
   * @returns The options saved, or why they were not.
   * @example const saved = await pluginConfig.savePluginConfig('autopilot', { configuration: { mode: 'wind' } });
   */
  public async savePluginConfig(pluginId: string, request: Partial<IPluginConfigState>): Promise<ISkHttpResult<IPluginConfigState>> {
    return this.save(await this.getPlugin(pluginId), request);
  }

  /**
   * Enables several plugins, each with the configuration it has.
   *
   * @param pluginIds The plugins to enable.
   * @returns Those that could not be enabled; empty when all are.
   * @example const failed = await pluginConfig.enablePlugins(['tracks', 'freeboard-sk']);
   */
  public async enablePlugins(pluginIds: readonly string[]): Promise<string[]> {
    const plugins = await this.listPlugins();
    const results = await Promise.all(pluginIds.map(id => this.save(pluginIn(plugins, id), { enabled: true })));
    return pluginIds.filter((_id, index) => !results[index].ok);
  }

  private async save(plugin: ISkHttpResult<ISignalkPlugin>, request: Partial<IPluginConfigState>): Promise<ISkHttpResult<IPluginConfigState>> {
    if (!plugin.ok) return plugin;
    const { id, state } = plugin.data;
    const body: IPluginConfigState = { ...state, ...request, configuration: { ...state.configuration, ...request.configuration } };
    const saved = await skHttpRequest(this.http, 'POST', this.toServerUrl(`/plugins/${encodeURIComponent(id)}/config`), { body });
    return saved.ok ? { ...saved, data: body } : saved;
  }

  private listPlugins(): Promise<ISkHttpResult<IRawPlugin[]>> {
    return skHttpRequest<IRawPlugin[]>(this.http, 'GET', this.toServerUrl('/plugins'), { validate: Array.isArray });
  }

  private toServerUrl(path: string): string {
    return `${this.connection.serverUrl}${path}`;
  }
}

function pluginIn(list: ISkHttpResult<IRawPlugin[]>, pluginId: string): ISkHttpResult<ISignalkPlugin> {
  if (!list.ok) return list;
  const raw = list.data.find(plugin => plugin.id === pluginId);
  if (!raw) return { ok: false, error: { reason: 'not-found', message: `The server does not have the plugin ${pluginId}` } };
  if (!raw.data) return { ok: false, error: { reason: 'bad-response', message: `The server could not read the options of the plugin ${pluginId}` } };
  const { configuration = {}, enabled = false, enableLogging = false, enableDebug = false } = raw.data;
  return { ok: true, statusCode: list.statusCode, data: { id: raw.id, state: { configuration, enabled, enableLogging, enableDebug } } };
}
