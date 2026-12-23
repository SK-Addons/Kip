import { Directive, computed, signal } from '@angular/core';
import { cloneDeep, merge } from 'lodash-es';
import type { IPathArray, IWidgetSvcConfig } from '../interfaces/widgets-interface';

/**
 * A path the widget declares not configurable (`isPathConfigurable: false`) belongs to the code:
 * its default replaces whatever a saved config holds, so a changed root or sample time in the code
 * reaches widgets saved before. List paths (`IWidgetPath[]`) are the user's and are left alone.
 */
function withFixedPaths(merged: IWidgetSvcConfig, base: IWidgetSvcConfig): IWidgetSvcConfig {
  const defaults = base.paths;
  if (!defaults || Array.isArray(defaults) || !merged.paths || Array.isArray(merged.paths)) return merged;
  for (const [key, path] of Object.entries(defaults)) {
    if (path?.isPathConfigurable === false) (merged.paths as IPathArray)[key] = cloneDeep(path);
  }
  return merged;
}

@Directive({
  selector: '[widget-runtime]',
  exportAs: 'widgetRuntime'
})
/**
 * Runtime directive merges a widget's default configuration with the (possibly user-edited)
 * saved configuration.
 */
export class WidgetRuntimeDirective {
  // Default config input (the `defaultConfig` of the widget's definition)
  protected defaultConfig = signal<IWidgetSvcConfig | undefined>(undefined);

  // Internal runtime config
  private _runtimeConfig = signal<IWidgetSvcConfig | undefined>(undefined);
  /**
   * Merged runtime options (default + user). Returns identical object instance when
   * neither underlying reference changed, enabling efficient consumers.
   */
  public options = computed<IWidgetSvcConfig | undefined>(() => {
    const base = this.defaultConfig();
    const user = this._runtimeConfig();
    return base && user
      ? withFixedPaths(merge(cloneDeep(base), cloneDeep(user)), base)
      : cloneDeep(base ?? user);
  });

  /** Set (replace) the user runtime portion of the configuration. */
  public setRuntimeConfig(cfg: IWidgetSvcConfig | undefined): void {
    this._runtimeConfig.set(cfg);
  }

  /** Seed both default and saved configs (called once by Host2 before child creation). */
  public initialize(defaultCfg: IWidgetSvcConfig | undefined, savedCfg: IWidgetSvcConfig | undefined): void {
    if (defaultCfg) this.defaultConfig.set(defaultCfg);
    if (savedCfg) this._runtimeConfig.set(savedCfg);
  }
}
