import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { NgGridStackWidget } from 'gridstack/dist/angular';
import { beforeEach, describe, expect, it } from 'vitest';
import { datasetsForWidget, WidgetDatasetOrchestratorService } from './widget-dataset-orchestrator.service';
import { Dashboard, DashboardService } from '../dashboard/dashboard.service';
import { WidgetService } from '../dashboard/widget.service';
import { ConfigService, TConfigStatus } from '../config/config.service';
import type { IWidgetSvcConfig } from '../interfaces/widgets-interface';

const widget = (uuid: string, type: string, config: Partial<IWidgetSvcConfig> = {}, children?: NgGridStackWidget[]): NgGridStackWidget => ({
  id: uuid,
  props: { widgetProperties: { uuid, type, config: config as IWidgetSvcConfig } },
  ...(children ? { subGridOpts: { children } } : {})
});
const chart = (uuid: string, path = 'self.navigation.speedOverGround') => widget(uuid, 'widget-data-chart', { datachartPath: path });

describe('datasetsForWidget', () => {
  it('gives a Data Chart its dataset, with the default source and a label that restarts it on a unit change', () => {
    expect(datasetsForWidget('c', 'widget-data-chart', {
      datachartPath: ' self.navigation.speedOverGround ', datachartSource: '', timeScale: 'minute', period: 10, convertUnitTo: 'knots'
    } as IWidgetSvcConfig)).toEqual([{
      uuid: 'c', path: 'self.navigation.speedOverGround', pathSource: 'default', timeScaleFormat: 'minute', period: 10,
      label: 'self.navigation.speedOverGround|knots||minute|10'
    }]);
    expect(datasetsForWidget('c', 'widget-data-chart', {} as IWidgetSvcConfig)).toEqual([]);
  });

  it('gives a Numeric its mini-chart dataset only while the mini-chart is shown', () => {
    const cfg = { paths: { numericPath: { path: 'self.environment.depth.belowKeel', source: 'nmea.1' } } } as unknown as IWidgetSvcConfig;

    expect(datasetsForWidget('n', 'widget-numeric', cfg)).toEqual([]);
    expect(datasetsForWidget('n', 'widget-numeric', { ...cfg, showMiniChart: true })).toEqual([expect.objectContaining({
      uuid: 'n', path: 'self.environment.depth.belowKeel', pathSource: 'nmea.1', period: 0.2, sampleTime: 500
    })]);
  });

  it('gives Wind Trends its direction and speed datasets over its time scale', () => {
    const datasets = datasetsForWidget('w', 'widget-windtrends-chart', { timeScale: 'Last 5 Minutes' } as IWidgetSvcConfig);

    expect(datasets.map(({ uuid, path, timeScaleFormat }) => ({ uuid, path, timeScaleFormat }))).toEqual([
      { uuid: 'w-twd', path: 'self.environment.wind.directionTrue', timeScaleFormat: 'Last 5 Minutes' },
      { uuid: 'w-tws', path: 'self.environment.wind.speedTrue', timeScaleFormat: 'Last 5 Minutes' }
    ]);
  });

  it('gives other widgets none', () => {
    expect(datasetsForWidget('g', 'widget-gauge-ng-radial', {} as IWidgetSvcConfig)).toEqual([]);
  });
});

describe('WidgetDatasetOrchestratorService', () => {
  let service: WidgetDatasetOrchestratorService;
  const status = signal<TConfigStatus>('ready');
  const dashboards = signal<Dashboard[]>([]);
  const draft = signal<{ id: string; widgets: NgGridStackWidget[] } | null>(null);

  beforeEach(() => {
    status.set('ready');
    dashboards.set([]);
    draft.set(null);
    TestBed.configureTestingModule({
      providers: [
        { provide: ConfigService, useValue: { status } },
        { provide: DashboardService, useValue: { dashboards, draft } },
        { provide: WidgetService, useValue: { getDefaultConfig: () => undefined } }
      ]
    });
    service = TestBed.inject(WidgetDatasetOrchestratorService);
  });

  const uuids = () => service.wanted().map(({ uuid }) => uuid);

  it('wants the datasets of the widgets of all dashboards, group children included', () => {
    dashboards.set([
      { id: 'a', configuration: [chart('top'), widget('group', 'group-widget', {}, [chart('child'), widget('wind', 'widget-windtrends-chart')])] },
      { id: 'b', configuration: [chart('other')] }
    ]);

    // Wind Trends saved before it had a time scale still gets the widget's default one.
    expect(uuids()).toEqual(['top', 'child', 'wind-twd', 'wind-tws', 'other']);
  });

  it('counts the edited dashboard with its draft: a chart added records at once, a cancelled edit leaves nothing', () => {
    dashboards.set([{ id: 'a', configuration: [chart('saved')] }, { id: 'b', configuration: [chart('other')] }]);

    draft.set({ id: 'a', widgets: [chart('saved'), chart('added')] });
    expect(uuids()).toEqual(['saved', 'added', 'other']);

    draft.set(null);
    expect(uuids()).toEqual(['saved', 'other']);
  });

  it('stops wanting the datasets of a deleted dashboard', () => {
    dashboards.set([{ id: 'a', configuration: [chart('gone')] }, { id: 'b', configuration: [chart('kept')] }]);
    dashboards.set([{ id: 'b', configuration: [chart('kept')] }]);

    expect(uuids()).toEqual(['kept']);
  });

  it('keeps the datasets it wants while the configuration is read again: recording goes on', () => {
    dashboards.set([{ id: 'a', configuration: [chart('c')] }]);
    expect(uuids()).toEqual(['c']);

    status.set('loading');
    dashboards.set([]);
    expect(uuids()).toEqual(['c']);
  });

  it('wants none until the configuration is ready', () => {
    dashboards.set([{ id: 'a', configuration: [chart('c')] }]);

    status.set('upgrade-required');
    expect(uuids()).toEqual([]);
    status.set('ready');
    expect(uuids()).toEqual(['c']);
  });
});
