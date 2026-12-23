import type { Mock } from 'vitest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ELECTRICAL_WIDGET_FAMILY_DESCRIPTORS } from '../contracts/electrical-widget-family.contract';
import type { IKipSeriesDefinition, IKipTemplateSeriesDefinition } from '../contracts/kip-series-contract';
import type { IWidget } from '../interfaces/widgets-interface';
import type { WidgetConfig } from '../widget/widget-config';
import { WidgetService } from '../widget/widget.service';
import { DashboardHistorySeriesSyncService } from './dashboard-history-series-sync.service';
import { HistoryApiClientService } from './history-api-client.service';
import { KipSeriesApiClientService } from './kip-series-api-client.service';
import { WidgetHistorySeriesService } from './widget-history-series.service';

const concrete = (path: string, change: Partial<IKipSeriesDefinition> = {}): IKipSeriesDefinition => ({
  seriesId: `widget-1:${path}`,
  datasetUuid: `widget-1:${path}`,
  ownerWidgetUuid: 'widget-1',
  ownerWidgetSelector: 'widget-numeric',
  path,
  source: 'default',
  enabled: true,
  ...change
} as IKipSeriesDefinition);

const template = (change: Partial<IKipTemplateSeriesDefinition> = {}): IKipTemplateSeriesDefinition => ({
  seriesId: 'widget-1:batteries-template',
  datasetUuid: 'widget-1:batteries-template',
  ownerWidgetUuid: 'widget-1',
  ownerWidgetSelector: 'widget-bms',
  path: 'self.electrical.batteries.*',
  expansionMode: 'bms-battery-tree',
  familyKey: 'batteries',
  allowedIds: null,
  enabled: true,
  ...change
});

describe('WidgetHistorySeriesService', () => {
  let service: WidgetHistorySeriesService;
  let resolveSeriesForWidget: Mock;
  let getSeriesDefinitions: Mock;
  let getPaths: Mock;
  let getValues: Mock;
  let withListPaths: Mock;

  beforeEach(() => {
    resolveSeriesForWidget = vi.fn().mockReturnValue([]);
    getSeriesDefinitions = vi.fn().mockResolvedValue([]);
    getPaths = vi.fn().mockResolvedValue([]);
    getValues = vi.fn().mockResolvedValue(null);
    withListPaths = vi.fn((_type: string, config: WidgetConfig) => config);
    TestBed.configureTestingModule({
      providers: [
        { provide: DashboardHistorySeriesSyncService, useValue: { resolveSeriesForWidget } },
        { provide: WidgetService, useValue: { withListPaths } },
        { provide: KipSeriesApiClientService, useValue: { getSeriesDefinitions } },
        { provide: HistoryApiClientService, useValue: { getPaths, getValues } }
      ]
    });
    service = TestBed.inject(WidgetHistorySeriesService);
  });

  describe('seriesOf', () => {
    const widget = (config: unknown, type = 'widget-numeric'): IWidget => ({ uuid: 'widget-1', type, config }) as IWidget;
    const onPath = (pathType: string, change = {}): IWidget =>
      widget({ paths: { main: { path: 'self.navigation.speedThroughWater', pathType } }, ...change });

    it('gives the series on a numeric path, without asking the plugin', async () => {
      const series = [concrete('self.navigation.speedThroughWater')];
      resolveSeriesForWidget.mockReturnValue(series);

      expect(await service.seriesOf(onPath('number'))).toEqual(series);
      expect(getSeriesDefinitions).not.toHaveBeenCalled();
    });

    it('reads the paths of the items of a list too', async () => {
      const series = [concrete('self.navigation.speedThroughWater')];
      resolveSeriesForWidget.mockReturnValue(series);
      withListPaths.mockReturnValueOnce({ paths: { row: { path: 'self.navigation.speedThroughWater', pathType: 'number' } } });

      expect(await service.seriesOf(widget({}))).toEqual(series);
    });

    it.each([
      ['has no numeric path', onPath('string'), true],
      ['turns history off', onPath('number', { supportAutomaticHistoricalSeries: false }), true],
      ['has no config', widget(undefined), true],
      ['has only disabled series', onPath('number'), false]
    ])('gives none when the widget %s', async (_case, shownWidget, enabled) => {
      resolveSeriesForWidget.mockReturnValue([concrete('self.navigation.speedThroughWater', { enabled })]);

      expect(await service.seriesOf(shownWidget)).toEqual([]);
    });

    it('gives an electrical widget its own enabled series from the plugin, with or without the self prefix', async () => {
      resolveSeriesForWidget.mockReturnValue([template()]);
      const own = [
        concrete('self.electrical.batteries.house.current'),
        concrete('electrical.batteries.start.current')
      ];
      getSeriesDefinitions.mockResolvedValue([
        ...own,
        concrete('self.electrical.batteries.house.current', { ownerWidgetUuid: 'widget-2' }),
        concrete('self.electrical.batteries.off.current', { enabled: false }),
        concrete('self.electrical.batteriesOther.house.current')
      ]);

      expect(await service.seriesOf(widget({}, 'widget-bms'))).toEqual(own);
    });

    it('gives an electrical widget none when the plugin has none for it', async () => {
      resolveSeriesForWidget.mockReturnValue([template()]);

      expect(await service.seriesOf(widget({}, 'widget-bms'))).toEqual([]);
    });

    it('keeps the template series when the plugin list cannot be read', async () => {
      resolveSeriesForWidget.mockReturnValue([template()]);
      getSeriesDefinitions.mockResolvedValue(null);

      expect(await service.seriesOf(widget({}, 'widget-bms'))).toEqual([template()]);
    });
  });

  describe('concreteSeries', () => {
    const pathsOf = async (series: IKipSeriesDefinition): Promise<string[]> =>
      (await service.concreteSeries(series, 'PT1H')).map(({ path }) => path);

    it('returns a series on an exact path as it is, without asking the server', async () => {
      const series = concrete('self.navigation.speedThroughWater');

      expect(await service.concreteSeries(series, 'PT1H')).toEqual([series]);
      expect(getPaths).not.toHaveBeenCalled();
    });

    it('makes one series per path, each with its own id and nothing left of the template', async () => {
      getPaths.mockResolvedValue(['electrical.batteries.house.current', 'electrical.batteries.start.current']);

      const series = await service.concreteSeries(template({ source: 'can0.115' }), 'PT8H');

      expect(getPaths).toHaveBeenCalledWith({ duration: 'PT8H' });
      expect(series.map(({ seriesId }) => seriesId)).toEqual(['widget-1:batteries-template:resolved:0', 'widget-1:batteries-template:resolved:1']);
      expect(series[0]).toMatchObject({ path: 'electrical.batteries.house.current', source: 'can0.115', expansionMode: null, familyKey: null, allowedIds: null });
    });

    it('takes every path under a plain wildcard, once each', async () => {
      getPaths.mockResolvedValue(['self.tanks.fuel.0.currentLevel', 'tanks.fuel.0.currentLevel', 'tanks.fuel.1.capacity', 'tanksOther.level']);

      expect(await pathsOf(concrete('self.tanks.*'))).toEqual(['tanks.fuel.0.currentLevel', 'tanks.fuel.1.capacity']);
    });

    it('keeps only the allowed devices, whose ids may hold dots', async () => {
      getPaths.mockResolvedValue([
        'electrical.batteries.bank.1.current',
        'electrical.batteries.bank.1.capacity.stateOfCharge',
        'electrical.batteries.bank.2.stateOfCharge',
        'electrical.batteries.bank.3.current',
        'electrical.batteries.current'
      ]);

      expect(await pathsOf(template({ allowedIds: ['bank.1', 'bank.2'] }))).toEqual([
        'electrical.batteries.bank.1.current',
        'electrical.batteries.bank.1.capacity.stateOfCharge',
        'electrical.batteries.bank.2.stateOfCharge'
      ]);
    });

    it.each([
      ['widget-solar-charger', 'solar-tree', 'solar', ['panelPower', 'current'], 'voltage'],
      ['widget-charger', 'charger-tree', 'chargers', ['voltage', 'current'], 'temperature'],
      ['widget-inverter', 'inverter-tree', 'inverters', ['voltage', 'current'], 'frequency'],
      ['widget-alternator', 'alternator-tree', 'alternators', ['voltage', 'current'], 'frequency'],
      ['widget-ac', 'ac-tree', 'ac', ['line1.voltage', 'line2.current', 'line3.frequency'], 'line1.power']
    ] as const)('keeps only the metrics of the family: %s', async (ownerWidgetSelector, expansionMode, familyKey, metrics, other) => {
      const root = `electrical.${familyKey}.main`;
      getPaths.mockResolvedValue([...metrics, other].map(metric => `${root}.${metric}`));

      expect(await pathsOf(template({ ownerWidgetSelector, expansionMode, familyKey, path: `self.electrical.${familyKey}.*`, allowedIds: ['main'] })))
        .toEqual(metrics.map(metric => `${root}.${metric}`));
    });

    it.each([
      ['no path matches', ['electrical.solar.main.current']],
      ['the server gives no paths', null]
    ])('returns the template itself when %s', async (_case, paths) => {
      getPaths.mockResolvedValue(paths);

      expect(await service.concreteSeries(template(), 'PT1H')).toEqual([template()]);
    });
  });

  describe('valuesOf', () => {
    it('reads the averages of the path, from the series source', async () => {
      getValues.mockResolvedValue({
        values: [{ path: 'navigation.speedThroughWater', method: 'average' }],
        data: [['2026-01-01T00:00:00Z', 3.2], ['2026-01-01T00:00:30Z', null]]
      });

      const points = await service.valuesOf(concrete('self.navigation.speedThroughWater', { source: 'can0.115' }), 'PT1H');

      expect(getValues).toHaveBeenCalledWith({
        paths: 'navigation.speedThroughWater:avg|can0.115',
        context: 'vessels.self',
        duration: 'PT1H',
        resolution: 30
      });
      expect(points.map(({ timestamp, value }) => [timestamp, value])).toEqual([
        [Date.parse('2026-01-01T00:00:00Z'), 3.2],
        [Date.parse('2026-01-01T00:00:30Z'), null]
      ]);
    });

    it('asks for no source on default, and for no context when neither the series nor its path gives one', async () => {
      await service.valuesOf(concrete('navigation.speedThroughWater'), 'PT1H');

      expect(getValues).toHaveBeenCalledWith(expect.objectContaining({ paths: 'navigation.speedThroughWater:avg', context: undefined }));
    });

    it('asks for the context of the series when it has one', async () => {
      await service.valuesOf(concrete('self.navigation.speedThroughWater', { context: 'vessels.other' }), 'PT1H');

      expect(getValues).toHaveBeenCalledWith(expect.objectContaining({ context: 'vessels.other' }));
    });

    it.each([['PT15M', 8], ['PT8H', 240], ['PT24H', 720]] as const)('asks for about 120 values over %s', async (period, resolution) => {
      await service.valuesOf(concrete('navigation.speedThroughWater'), period);

      expect(getValues).toHaveBeenCalledWith(expect.objectContaining({ duration: period, resolution }));
    });

    it('gives none when the history cannot be read', async () => {
      expect(await service.valuesOf(concrete('navigation.speedThroughWater'), 'PT1H')).toEqual([]);
    });
  });

  it('has the metric of an electrical family that ends like another one first', () => {
    const suffixes = ELECTRICAL_WIDGET_FAMILY_DESCRIPTORS['widget-bms'].historyMetricSuffixes;
    expect(suffixes.indexOf('.capacity.stateOfCharge')).toBeLessThan(suffixes.indexOf('.stateOfCharge'));
  });
});
