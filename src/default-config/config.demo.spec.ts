import { describe, expect, it } from 'vitest';
import { DemoDashboardsConfig } from './config.demo.const';
import { DefaultDashboard } from './config.blank.dashboard';
import { WIDGET_REGISTRY } from '../app/widgets/widget-registry';
import { widgetsOf } from '../app/core/dashboard/dashboard-widgets.util';
import { SETTING_KEYS } from '../app/core/widget/widget-paths';

const PATH_KEYS: readonly string[] = SETTING_KEYS;

/** The keys of a saved config that its widget's `DEFAULT_CONFIG` does not declare, as dotted paths. */
function unknownKeys(saved: Record<string, unknown>, defaults: Record<string, unknown>, at = ''): string[] {
  return Object.entries(saved).flatMap(([key, value]) => {
    const here = at + key;
    if (!(key in defaults)) return [here];
    if (key === 'paths' && value && typeof value === 'object') {
      const declared = defaults[key] as Record<string, unknown>;
      return Object.entries(value).flatMap(([name, path]) => name in declared
        ? Object.keys(path as object).filter(field => !PATH_KEYS.includes(field)).map(field => `${here}.${name}.${field}`)
        : [`${here}.${name}`]);
    }
    const fallback = defaults[key];
    if (value && fallback && typeof value === 'object' && typeof fallback === 'object' && !Array.isArray(value)) {
      return unknownKeys(value as Record<string, unknown>, fallback as Record<string, unknown>, here + '.');
    }
    return [];
  });
}

describe.each([['demo', DemoDashboardsConfig], ['blank', DefaultDashboard]])('the %s dashboards', (_name, dashboards) => {
  const widgets = dashboards.flatMap(dashboard => widgetsOf(dashboard.configuration));

  it('hold widgets that KIP has', () => {
    const types = WIDGET_REGISTRY.map(({ selector }) => selector);
    expect(widgets.map(widget => widget.type).filter(type => !types.includes(type))).toEqual([]);
  });

  it.each(widgets.filter(widget => widget.config).map(widget => [widget.type, widget.config!] as const))(
    '%s uses only the config keys its widget declares', (type, config) => {
      const definition = WIDGET_REGISTRY.find(({ selector }) => selector === type)!;
      expect(unknownKeys(config as Record<string, unknown>, definition.config.DEFAULT_CONFIG as Record<string, unknown>)).toEqual([]);
    });
});
