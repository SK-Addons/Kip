import { Directive, computed, signal } from '@angular/core';
import type { WidgetConfig } from './widget-config';
import type { WidgetConfigFile } from './widget-definition';
import { withListPaths } from './widget-options';
import { resolvedConfig, savedConfig } from './widget-paths';

/**
 * The config a widget works with: its saved config (possibly being edited) over its `DEFAULT_CONFIG`, each path described by
 * its `PATHS` (`resolvedConfig()`).
 */
@Directive({
  selector: '[widget-runtime]',
  exportAs: 'widgetRuntime'
})
export class WidgetRuntimeDirective {
  /** The widget's `.config.ts`. */
  private readonly widget = signal<WidgetConfigFile | undefined>(undefined);
  private readonly _runtimeConfig = signal<WidgetConfig | undefined>(undefined);
  /** The config the widget works with: a new object only when the saved config or the widget changes. */
  public readonly options = computed<WidgetConfig | undefined>(() => {
    const widget = this.widget();
    const user = this._runtimeConfig();
    return widget || user ? resolvedConfig(widget, user) : undefined;
  });
  /** The config as the dashboard saves it (`savedConfig()`). */
  public readonly saved = computed<WidgetConfig | undefined>(() => {
    const config = this.options();
    return config && savedConfig(this.widget(), config);
  });
  /** The config whose paths the live data follows, those of the widget's lists included (`withListPaths()`). */
  public readonly followed = computed<WidgetConfig | undefined>(() => {
    const config = this.options();
    return config && withListPaths(config, this.widget()?.OPTIONS);
  });

  /** Set (replace) the user runtime portion of the configuration. */
  public setRuntimeConfig(cfg: WidgetConfig | undefined): void {
    this._runtimeConfig.set(cfg);
  }

  /**
   * Gives the widget's `.config.ts` and its saved config, before the widget is created.
   *
   * @param widget The widget's `.config.ts`; undefined to work with the saved config alone.
   * @param savedCfg The saved config.
   * @example this.runtime.initialize(widgetService.getDefinition(type)?.config, widget.config);
   */
  public initialize(widget: WidgetConfigFile | undefined, savedCfg: WidgetConfig | undefined): void {
    if (widget) this.widget.set(widget);
    if (savedCfg) this._runtimeConfig.set(savedCfg);
  }
}
