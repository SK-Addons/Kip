import { describe, expect, it } from 'vitest';
import { DemoDashboardsConfig } from './config.demo.const';
import { DefaultDashboard } from './config.blank.dashboard';
import { WIDGET_REGISTRY } from '../app/widgets/widget-registry';

interface SavedWidget { props?: { widgetProperties?: { type?: string; config?: Record<string, unknown> } }; subGridOpts?: { children?: SavedWidget[] } }

const PATH_KEYS = ['path', 'source', 'sampleTime', 'convertUnitTo'];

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

function widgetsOf(widgets: SavedWidget[]): SavedWidget[] {
  return widgets.flatMap(widget => [widget, ...widgetsOf(widget.subGridOpts?.children ?? [])]);
}

describe.each([['demo', DemoDashboardsConfig], ['blank', DefaultDashboard]])('the %s dashboards', (_name, dashboards) => {
  const widgets = widgetsOf(dashboards.flatMap(dashboard => dashboard.configuration as SavedWidget[]));

  it('hold widgets that KIP has', () => {
    const types = WIDGET_REGISTRY.map(({ selector }) => selector);
    expect(widgets.map(widget => widget.props?.widgetProperties?.type).filter(type => !types.includes(type ?? ''))).toEqual([]);
  });

  it.each(widgets.filter(widget => widget.props?.widgetProperties?.config).map(widget => [widget.props!.widgetProperties!.type!, widget]))(
    '%s uses only the config keys its widget declares', (type, widget) => {
      const definition = WIDGET_REGISTRY.find(({ selector }) => selector === type)!;
      expect(unknownKeys(widget.props!.widgetProperties!.config!, definition.config.DEFAULT_CONFIG as Record<string, unknown>)).toEqual([]);
    });
});
