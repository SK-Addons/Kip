import type { WidgetDefinition } from './widget-definition';

/**
 * Whether the plugins a widget needs are on: all its required ones, and one of its any-of ones. The one rule of the
 * Add Widget list and of the check before adding.
 *
 * @param widget The widget, with the plugins it needs.
 * @param states The server's plugins, id → enabled; null when it did not say: no plugin counts as on.
 * @returns True when the widget can be added.
 * @example pluginsMet(widget, await pluginConfig.getPluginStates())
 */
export function pluginsMet(widget: Pick<WidgetDefinition, 'requiredPlugins' | 'anyOfPlugins'>, states: ReadonlyMap<string, boolean> | null): boolean {
  const isOn = (id: string): boolean => states?.get(id) === true;
  const anyOf = widget.anyOfPlugins ?? [];
  return (widget.requiredPlugins ?? []).every(isOn) && (!anyOf.length || anyOf.some(isOn));
}
