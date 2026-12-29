import { Directive, computed, inject, signal, type Signal } from '@angular/core';
import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetConfigFile } from '../../core/widget/widget-definition';
import { withListPaths } from '../../core/widget/widget-options';
import { resolvedConfig, savedConfig } from '../../core/widget/widget-paths';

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

/**
 * The config of a widget as the user set it, with its own type. To call in the widget's component.
 *
 * @param defaults The widget's `DEFAULT_CONFIG`.
 * @param paths The widget's `PATHS`, when it reads a path that only `PATHS` has (a fixed one): it gives the type of `paths`.
 * @returns The config, with the default of each key that was not saved, and each path described by the widget.
 * @example
 * private readonly config = widgetConfig(DEFAULT_CONFIG);
 * protected readonly layout = computed(() => this.config().layout);
 */
export function widgetConfig<D extends object, P = unknown>(defaults: D, paths?: P): Signal<ConfigOf<D, P>> {
  void paths;
  const { options } = inject(WidgetRuntimeDirective);
  return computed(() => (options() ?? defaults) as ConfigOf<D, P>);
}
