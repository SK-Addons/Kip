import { inject, Injectable, Type } from '@angular/core';
import { PluginConfigClientService } from '../plugin/plugin-config-client.service';
import { AuthenticationService } from '../session/authentication.service';
import type { IWidgetSvcConfig } from '../interfaces/widgets-interface';
import { withListPaths } from './widget-options';
import { WIDGET_CATEGORIES, WIDGET_DEFINITIONS, type WidgetDefinition } from './widget-definition';

/** A plugin a widget needs, as the widget list shows it. */
export interface IWidgetPluginStatus {
  name: string;
  /** Met for this session: installed for an administrator (who can enable it when adding), enabled for anyone else. */
  enabled: boolean;
  required: boolean;
  /** Installed on the server but not enabled. */
  disabled: boolean;
}

export interface WidgetWithPluginStatus extends WidgetDefinition {
  /** The widget can be chosen: its plugins are met for this session (see `IWidgetPluginStatus.enabled`). */
  isDependencyValid: boolean;
  pluginsStatus: IWidgetPluginStatus[];
  /** What to do when the widget cannot be chosen and only an administrator can fix it; null otherwise. */
  dependencyHint: string | null;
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
   * The default config of a widget type.
   *
   * @param selector The widget's type, e.g. `widget-numeric`.
   * @returns Its `defaultConfig`, not to be changed; undefined when the type is unknown.
   * @example const defaults = widgetService.getDefaultConfig('widget-numeric');
   */
  public getDefaultConfig(selector: string): IWidgetSvcConfig | undefined {
    return this.getDefinition(selector)?.defaultConfig;
  }

  /** The definition of a widget type; undefined when it is unknown. */
  public getDefinition(selector: string): WidgetDefinition | undefined {
    return this._definitions.find(widget => widget.selector === selector);
  }

  /**
   * The config of a widget with all the paths it follows in `paths`, those of its lists included (`withListPaths()`).
   *
   * @param selector The widget's type.
   * @param config Its config.
   * @returns The config to follow, not to save.
   * @example this.streams.applyDataConfigDiff(widgetService.withListPaths('widget-boolean-switch', config));
   */
  public withListPaths(selector: string, config: IWidgetSvcConfig): IWidgetSvcConfig {
    return withListPaths(config, this.getDefinition(selector)?.options);
  }

  /**
   * Returns the list of widget definitions, each enriched with plugin dependency status.
   *
   * The plugins' state comes from the list every session may read (`getPluginStates`), read once. A plugin is met
   * when it is installed, for an administrator (who can enable it when adding the widget), and when it is enabled,
   * for anyone else (D16 in `session-scenarios.md`). A widget can be chosen when all its required plugins are met and,
   * with any-of plugins, at least one of them. When a non-administrator cannot choose it, `dependencyHint` says
   * whether an administrator must enable or install a plugin.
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
    // An administrator can enable an installed plugin when adding the widget; anyone else needs it enabled.
    const admin = this._auth.isAdmin();
    const statusOf = (name: string, required: boolean): IWidgetPluginStatus => {
      const installed = states?.has(name) ?? false;
      const enabled = states?.get(name) === true;
      return { name, required, enabled: admin ? installed : enabled, disabled: installed && !enabled };
    };

    return this._definitions.map(widget => {
      const requiredStatus = (widget.requiredPlugins || []).map(dep => statusOf(dep, true));
      const anyOfStatus = (widget.anyOfPlugins || []).map(dep => statusOf(dep, false));
      const isDependencyValid = requiredStatus.every(p => p.enabled) && (anyOfStatus.length === 0 || anyOfStatus.some(p => p.enabled));
      let dependencyHint: string | null = null;
      if (!isDependencyValid && !admin) {
        const unmet = [...requiredStatus.filter(p => !p.enabled), ...(anyOfStatus.some(p => p.enabled) ? [] : anyOfStatus)];
        dependencyHint = unmet.every(p => p.disabled) ? 'an admin must enable it' : 'an admin must install it';
      }
      return { ...widget, isDependencyValid, pluginsStatus: [...requiredStatus, ...anyOfStatus], dependencyHint };
    });
  }

}
