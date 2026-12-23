import { describe, expect, it } from 'vitest';
import type { IConfig } from '../../interfaces/app-settings.interfaces';
import { upgradeConfig } from './upgrade-config.util';

const widget = (id: string, grid: Record<string, unknown>, config: Record<string, unknown> = {}) => ({
  id, selector: 'widget-numeric', ...grid, input: { widgetProperties: { uuid: id, type: 'widget-numeric', config } }
});

const version11 = (widgets: unknown[], app: Record<string, unknown> = {}) => ({
  app: { configVersion: 11, ...app },
  theme: { themeName: '' },
  dashboards: [{ id: 'd-0', name: 'Main', configuration: widgets }]
}) as unknown as IConfig;

const upgraded = (config: IConfig) => {
  const { app, dashboards } = upgradeConfig(config);
  return { app: app as unknown as Record<string, unknown>, widgets: dashboards[0].configuration as unknown as Record<string, never>[] };
};

describe('upgradeConfig', () => {
  it('takes version 11 to the current version, and leaves the original as it is', () => {
    const config = version11([widget('w-1', { x: 1, y: 0, w: 3, h: 4 })]);
    const original = structuredClone(config);

    const { app, widgets } = upgraded(config);

    expect(app).toMatchObject({ configVersion: 13, splitShellEnabled: false, splitShellSide: 'left', splitShellWidth: 0.2 });
    expect(widgets).toEqual([{
      id: 'w-1', x: 2, y: 0, w: 6, h: 8, component: 'widget-host2',
      props: { widgetProperties: { uuid: 'w-1', type: 'widget-numeric', config: {} } }
    }]);
    expect(config).toEqual(original);
  });

  it('gives a widget saved without width or height twice its minimum, or twice 1', () => {
    const { widgets } = upgraded(version11([widget('min', { x: 0, y: 0, minW: 2, minH: 3 }), widget('one', { x: 0, y: 0 })]));

    expect(widgets.map(({ w, h }) => [w, h])).toEqual([[4, 6], [2, 2]]);
  });

  it('puts a dataset of the user in the chart that shows it', () => {
    const dataset = { uuid: 'ds-1', path: 'self.navigation.speedOverGround', pathSource: 'default', period: 10, timeScaleFormat: 'minute' };
    const { app, widgets } = upgraded(version11(
      [widget('chart', { w: 1, h: 1 }, { datasetUUID: 'ds-1' })],
      { dataSets: [dataset, { ...dataset, uuid: 'w-1', editable: false }] }
    ));

    expect(widgets[0]['props']['widgetProperties']['config']).toEqual({
      datachartPath: 'self.navigation.speedOverGround', datachartSource: 'default', period: 10, timeScale: 'minute'
    });
    expect((app['dataSets'] as { uuid: string }[]).map(({ uuid }) => uuid)).toEqual(['w-1']);
  });

  it('renames the needle option of the gauges', () => {
    const { widgets } = upgraded(version11([widget('gauge', { w: 1, h: 1 }, { gauge: { type: 'ngLinear', useNeedle: true } })]));

    expect(widgets[0]['props']['widgetProperties']['config']['gauge']).toEqual({ type: 'ngLinear', enableNeedle: true });
  });
});
