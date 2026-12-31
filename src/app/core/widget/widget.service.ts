import { inject, Injectable, Type } from '@angular/core';
import { IdleLoaderService, LoadOrder } from '../platform/idle-loader.service';
import { PluginConfigClientService } from '../plugin/plugin-config-client.service';
import { AuthenticationService } from '../session/authentication.service';
import type { WidgetConfig } from './widget-config';
import { upperFirst } from 'lodash-es';
import { followedConfig } from './widget-paths';
import { pluginsMet } from './widget-plugins.util';
import { WIDGET_CATEGORIES, WIDGET_DEFINITIONS, type WidgetDefinition } from './widget-definition';

/** A plugin on the server: enabled, installed but off, not installed, or not known when the server could not be asked. */
export type TPluginState = 'on' | 'off' | 'missing' | 'unknown';

/** A plugin a widget needs, as the widget list shows it. */
export interface IWidgetPluginStatus {
  name: string;
  /** The widget needs it; otherwise it needs one of its any-of plugins. */
  required: boolean;
  state: TPluginState;
}

/** Why a widget cannot be chosen, and who can change that. */
export interface IWidgetVerdict {
  text: string;
  /** `action`: this session can; `locked`: only an administrator can; `unknown`: the server's plugins could not be read. */
  kind: 'action' | 'locked' | 'unknown';
}

export interface WidgetWithPluginStatus extends WidgetDefinition {
  /** The widget can be chosen: its plugins are on; an any-of widget needs one of them. */
  isDependencyValid: boolean;
  pluginsStatus: IWidgetPluginStatus[];
  /** Why it cannot be chosen; null when it can. */
  verdict: IWidgetVerdict | null;
}

/**
 * The widgets KIP knows, from their definitions: which can be added, the defaults of each type, and its component,
 * loaded on first use. It names no widget: to add one, see `widgets/widget-registry.ts`.
 */
@Injectable({
  providedIn: 'root'
})
export class WidgetService {
  private readonly _pluginConfig = inject(PluginConfigClientService);
  private readonly _auth = inject(AuthenticationService);
  private readonly _definitions = inject(WIDGET_DEFINITIONS);
  private readonly _idle = inject(IdleLoaderService);
  /** Loaded components, one promise per selector, so repeated and concurrent lookups share one `import()`. */
  private readonly _componentTypePromise = new Map<string, Promise<Type<unknown> | undefined>>();

  get categories(): readonly string[] {
    return WIDGET_CATEGORIES;
  }

  /**
   * Loads a widget's component on first use.
   *
   * @param selector The widget's type, e.g. `widget-numeric`.
   * @returns The component; undefined when the type is unknown or its code could not be loaded. A later call then tries
   * again.
   * @example const component = await widgetService.getComponentType('widget-numeric');
   */
  public getComponentType(selector: string): Promise<Type<unknown> | undefined> {
    const existing = this._componentTypePromise.get(selector);
    if (existing) return existing;

    const load = this.getDefinition(selector)?.load;
    if (!load) return Promise.resolve(undefined);

    const promise = load().catch((error: unknown) => {
      this._componentTypePromise.delete(selector);
      console.error('[WidgetService] Failed to load component for', selector, error);
      return undefined;
    });
    this._componentTypePromise.set(selector, promise);
    return promise;
  }

  /**
   * Loads the components of some widgets ahead of their first use. One that cannot be loaded is tried again when it
   * is shown.
   *
   * @param selectors The widgets' types; one may come several times.
   * @example widgetService.preload(['widget-numeric', 'widget-position']);
   */
  public preload(selectors: readonly string[]): void {
    for (const selector of selectors) void this.getComponentType(selector);
  }

  /**
   * Loads the components of all the widgets once KIP is idle, so that another dashboard or a new widget shows without
   * waiting for its code. Only the code loads: no widget is created.
   *
   * @param first The types that load before KIP's pages, those of the user's dashboards. The others load last.
   * @example widgetService.preloadAllWhenIdle(['widget-numeric', 'widget-position']);
   */
  public preloadAllWhenIdle(first: readonly string[]): void {
    for (const { selector, load } of this._definitions) {
      if (!load || this._componentTypePromise.has(selector)) continue;
      void this._idle.load(async () => {
        if (!await this.getComponentType(selector)) throw new Error(`${selector} could not be loaded`);
      }, first.includes(selector) ? LoadOrder.Dashboards : LoadOrder.Rest);
    }
  }

  /** The definition of a widget type; undefined when it is unknown. */
  public getDefinition(selector: string): WidgetDefinition | undefined {
    return this._definitions.find(widget => widget.selector === selector);
  }

  /**
   * The config of a widget with all the paths it follows (`followedConfig()` of `widget-paths.ts`), for its type.
   *
   * @param selector The widget's type.
   * @param config Its config, as saved.
   * @returns The config to follow, not to save.
   * @example const config = widgetService.followedConfig('widget-boolean-switch', widget.config);
   */
  public followedConfig(selector: string, config: WidgetConfig): WidgetConfig {
    return followedConfig(this.getDefinition(selector)?.config, config);
  }

  /**
   * Returns the list of widget definitions, each enriched with plugin dependency status.
   *
   * The plugins' state comes from the list every session may read (`getPluginStates`), read once. A widget can be
   * chosen when all its required plugins are on and, with any-of plugins, at least one of them. An administrator can
   * turn them on from the widget's card (D16 in `session-scenarios.md`). When it cannot be chosen, `verdict` says what is missing, and whether
   * only an administrator can fix it.
   *
   * @returns Promise resolving to an array of WidgetWithPluginStatus objects.
   *
   * Example usage:
   * ```typescript
   * const widgets = await widgetService.getKipWidgetsWithStatus();
   * widgets.forEach(widget => {
   *   console.log(widget.name, widget.isDependencyValid, widget.pluginsStatus);
   * });
   * ```
   */
  public async getKipWidgetsWithStatus(): Promise<WidgetWithPluginStatus[]> {
    const allDeps = new Set(this._definitions.flatMap(w => [...(w.requiredPlugins || []), ...(w.anyOfPlugins || [])]));
    // Installed and enabled, from the list every session may read.
    const states = allDeps.size ? await this._pluginConfig.getPluginStates() : null;
    // Only an administrator can turn a plugin on, from the widget's card.
    const admin = this._auth.isAdmin();
    const statusOf = (name: string, required: boolean): IWidgetPluginStatus =>
      ({ name, required, state: !states ? 'unknown' : !states.has(name) ? 'missing' : states.get(name) ? 'on' : 'off' });

    return this._definitions.map(widget => {
      const required = (widget.requiredPlugins || []).map(dep => statusOf(dep, true));
      const anyOf = (widget.anyOfPlugins || []).map(dep => statusOf(dep, false));
      const isDependencyValid = pluginsMet(widget, states);
      return { ...widget, isDependencyValid, pluginsStatus: [...required, ...anyOf], verdict: isDependencyValid ? null : verdictOf(required, anyOf, admin) };
    });
  }

}

function isOn(plugin: IWidgetPluginStatus): boolean {
  return plugin.state === 'on';
}

/**
 * What is missing for a widget that cannot be chosen, every step of it, said for an administrator or for anyone else.
 *
 * @example verdictOf([racer], [], false) // { text: 'An admin must turn on signalk-racer.', kind: 'locked' }
 */
function verdictOf(required: IWidgetPluginStatus[], anyOf: IWidgetPluginStatus[], admin: boolean): IWidgetVerdict {
  if ([...required, ...anyOf].some(plugin => plugin.state === 'unknown')) {
    return { text: 'The server\'s plugins could not be read. Try again later.', kind: 'unknown' };
  }
  const named = (plugins: IWidgetPluginStatus[]): string => plugins.map(plugin => plugin.name).join(', ');
  const steps: string[] = [];
  const missing = required.filter(plugin => plugin.state === 'missing');
  if (missing.length) steps.push(`install ${named(missing)}`);
  const off = required.filter(plugin => plugin.state === 'off');
  if (off.length) steps.push(`turn on ${named(off)}`);
  if (anyOf.length && !anyOf.some(isOn)) {
    const offAnyOf = anyOf.filter(plugin => plugin.state === 'off');
    steps.push(offAnyOf.length ? `turn on one of ${named(offAnyOf)}` : `install one of ${named(anyOf)}`);
  }
  const all = steps.join(', then ');
  return admin
    ? { text: `${upperFirst(all)} to add this widget.`, kind: 'action' }
    : { text: `An admin must ${all}.`, kind: 'locked' };
}
