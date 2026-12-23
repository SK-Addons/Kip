import type { WidgetDefinition } from './widget-definition';

/** The plugins that keep a widget from being added, by id. Both lists are empty when it can be. */
export interface IBlockingPlugins {
  /** Required plugins that are not enabled: each must be. */
  required: string[];
  /** Installed plugins of which the widget needs one, when none is enabled. */
  anyOf: string[];
}

/**
 * Finds the plugins to enable before a widget can be added. When none of its any-of plugins is installed, they do
 * not keep it from being added.
 *
 * @param widget The widget, with the plugins it needs.
 * @param states The server's plugins, id → enabled; null when it did not say: no plugin counts as enabled.
 * @returns The plugins to enable.
 * @example blockingPlugins(widget, await pluginConfig.getPluginStates()).required
 */
export function blockingPlugins(
  widget: Pick<WidgetDefinition, 'requiredPlugins' | 'anyOfPlugins'>,
  states: ReadonlyMap<string, boolean> | null
): IBlockingPlugins {
  const isEnabled = (id: string): boolean => states?.get(id) === true;
  const installedAnyOf = [...new Set(widget.anyOfPlugins ?? [])].filter(id => states?.has(id));
  return {
    required: [...new Set(widget.requiredPlugins ?? [])].filter(id => !isEnabled(id)),
    anyOf: installedAnyOf.some(isEnabled) ? [] : installedAnyOf
  };
}
