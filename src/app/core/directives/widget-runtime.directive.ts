import { Directive, computed, effect, input, signal, untracked } from '@angular/core';
import { cloneDeep, merge } from 'lodash-es';
import type { IPathArray, IWidgetPath, IWidgetSvcConfig } from '../interfaces/widgets-interface';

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
 * saved configuration. It memoizes the merged object to provide a stable reference unless
 * either source reference changes, reducing downstream signal churn.
 */
export class WidgetRuntimeDirective {
  // Manual config input (optional override, typically for embedded hardcoded widgets. See widget-autopilot)
  public config = input<IWidgetSvcConfig | undefined>();

  // Default config input (typically from widget manifest DEFAULT_CONFIG)
  protected defaultConfig = signal<IWidgetSvcConfig | undefined>(undefined);

  // Internal runtime config
  private _runtimeConfig = signal<IWidgetSvcConfig | undefined>(undefined);
  private lastBaseRef: IWidgetSvcConfig | undefined;
  private lastUserRef: IWidgetSvcConfig | undefined;
  private lastMergedRef: IWidgetSvcConfig | undefined;

  /**
   * Merged runtime options (default + user). Returns identical object instance when
   * neither underlying reference changed, enabling efficient consumers.
   */
  public options = computed<IWidgetSvcConfig | undefined>(() => {
    const base = this.defaultConfig();
    const user = this._runtimeConfig();
    // Fast path reuse if references unchanged
    if (this.lastMergedRef && base === this.lastBaseRef && user === this.lastUserRef) {
      return this.lastMergedRef;
    }
    let merged: IWidgetSvcConfig | undefined;
    if (base && user) {
      merged = withFixedPaths(merge(cloneDeep(base), cloneDeep(user)), base);
    } else if (base && !user) {
      merged = cloneDeep(base);
    } else if (!base && user) {
      merged = cloneDeep(user);
    } else {
      merged = undefined;
    }
    this.lastBaseRef = base;
    this.lastUserRef = user;
    this.lastMergedRef = merged;
    return merged;
  });

  /** Convenience: first configured path key (widgets needing only a single path can use this). */
  public firstPathKey = computed<string | undefined>(() => {
    const cfg = this.options();
    if (!cfg?.paths) return undefined;
    const keys = Object.keys(cfg.paths);
    return keys.length ? keys[0] : undefined;
  });

  constructor() {
    effect(() => {
      const conf = this.config();
      untracked(() => {
        if (conf) this.setRuntimeConfig(conf);
      });
    });
  }

  /** Retrieve a single path config safely from current merged options. */
  public getPathCfg(pathKey: string): IWidgetPath | undefined {
    const cfg = this.options();
    const paths = cfg?.paths;
    if (!paths || Array.isArray(paths)) return undefined;
    return (paths as IPathArray)[pathKey];
  }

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
