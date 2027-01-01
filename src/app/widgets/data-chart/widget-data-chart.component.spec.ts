import { formatNumber } from '../../widget-kit/text/number-format.util';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { WidgetDataDirective } from '../../widget-kit/runtime/widget-data.directive';
import { DataService, emptyPathUpdate, type IPathUpdate } from '../../core/data/data.service';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { BehaviorSubject, concat, of, Subject } from 'rxjs';

// vi.doMock is not hoisted, so the component is imported dynamically after it (see beforeAll).
vi.doMock('chart.js', () => {
  class MockChart {
    static defaults = {
      color: '#000',
      font: { family: 'sans-serif' },
    };

    static register = vi.fn();

    public config: { type: string; data: unknown; options: unknown; plugins?: unknown[] };
    public data: unknown;
    public options: unknown;

    constructor(_ctx: unknown, config: { type: string; data: unknown; options: unknown; plugins?: unknown[] }) {
      this.config = config;
      this.data = config.data;
      this.options = config.options;
    }

    update = vi.fn();
    destroy = vi.fn();
  }

  class Stub {}

  return {
    Chart: MockChart,
    TimeScale: Stub,
    LinearScale: Stub,
    LineController: Stub,
    PointElement: Stub,
    LineElement: Stub,
    Filler: Stub,
    Title: Stub,
    SubTitle: Stub,
  };
});

import type { WidgetDataChartComponent as WidgetDataChartComponentType } from './widget-data-chart.component';
import { DEFAULT_CONFIG } from './widget-data-chart.config';
import { DatasetStreamService, type IDatasetServiceDatapoint } from '../../core/history/dataset-stream.service';
import { UnitsService } from '../../core/data/units.service';
import { WidgetRuntimeDirective } from '../../widget-kit/runtime/widget-runtime.directive';

const point = (timestamp: number, value: number): IDatasetServiceDatapoint =>
  ({ timestamp, data: { value, sma: value + 0.5, lastAverage: value, lastMinimum: value, lastMaximum: value } });

describe('WidgetDataChartComponent', () => {
  let WidgetDataChartComponent: typeof WidgetDataChartComponentType;
  let component: WidgetDataChartComponentType;
  let fixture: ComponentFixture<WidgetDataChartComponentType>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let runtimeConfig: any;
  /** The widget's config, as the options dialog changes it. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const options = signal<any>(undefined);
  let live: Subject<IDatasetServiceDatapoint>;
  /** The charted path, as Signal K sends it. */
  let pathUpdates: BehaviorSubject<IPathUpdate>;

  beforeAll(async () => {
    ({ WidgetDataChartComponent } = await import('./widget-data-chart.component'));
    runtimeConfig = buildRuntimeConfig();
  });

  const buildRuntimeConfig = () => ({
    ...DEFAULT_CONFIG,
    title: 'Data Chart',
    datachartPath: 'navigation.speedOverGround',
    datachartSource: null,
    timeScale: 'minute',
    period: 10,
    color: 'contrast',
    showTitle: true,
    showYScale: false,
    showTimeScale: false,
    verticalChart: false,
    inverseYAxis: false,
    startScaleAtZero: false,
    enableMinMaxScaleLimit: false,
    yScaleSuggestedMin: undefined,
    yScaleSuggestedMax: undefined,
    yScaleMin: undefined,
    yScaleMax: undefined,
    datasetAverageArray: 'sma',
    series: 'both',
    trackAgainstAverage: false,
    showDatasetMinimumValueLine: false,
    showDatasetMaximumValueLine: false,
    showDatasetAverageValueLine: true,
    numDecimal: 1,
    convertUnitTo: null,
  });

  beforeEach(async () => {
    options.set(runtimeConfig);
    live = new Subject();
    pathUpdates = new BehaviorSubject(emptyPathUpdate());
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const runtimeStub: any = {
      options,
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const datasetServiceStub: any = {
      getDatasetConfig: () => ({ period: 10, timeScaleFormat: 'minute' }),
      getDataSourceInfo: () => ({ maxDataPoints: 30, sampleTime: 1000 }),
      getDatasetBatchThenLiveObservable: () => concat(of([point(1, 4)]), live),
      getDatasetSourceObservable: () => null,
      datasets: signal(new Map()),
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const unitsServiceStub: any = {
      convertToUnit: (unit: string, value: number) => unit !== 'l/nm' ? value : value > 0 ? 1 / value : null,
      getSymbol: (unit: string | null | undefined) => unit ?? '',
    };

    await TestBed.configureTestingModule({
      imports: [WidgetDataChartComponent],
      providers: [
        { provide: WidgetRuntimeDirective, useValue: runtimeStub },
        { provide: DatasetStreamService, useValue: datasetServiceStub },
        { provide: UnitsService, useValue: unitsServiceStub },
        WidgetDataDirective,
        { provide: DataService, useValue: { readPath: () => pathUpdates } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(WidgetDataChartComponent);
    component = fixture.componentInstance;

    fixture.componentRef.setInput('id', 'widget-data-chart-1');
    fixture.componentRef.setInput('type', 'widget-data-chart');
    fixture.componentRef.setInput('theme', {
      contrast: '#fff',
      contrastDim: '#ccc',
      contrastDimmer: '#999',
      blue: '#00f',
      blueDim: '#00c',
      blueDimmer: '#009',
      green: '#0f0',
      greenDim: '#0c0',
      greenDimmer: '#090',
      pink: '#f0f',
      pinkDim: '#c0c',
      pinkDimmer: '#909',
      orange: '#f90',
      orangeDim: '#c70',
      orangeDimmer: '#950',
      purple: '#90f',
      purpleDim: '#70c',
      purpleDimmer: '#509',
      grey: '#888',
      greyDim: '#666',
      greyDimmer: '#444',
      yellow: '#ff0',
      yellowDim: '#cc0',
      yellowDimmer: '#990',
    });

    fixture.detectChanges();

    const canvas = component.widgetDataChart()?.nativeElement as HTMLCanvasElement | undefined;
    if (canvas) {
      vi.spyOn(canvas, 'getContext').mockReturnValue({} as CanvasRenderingContext2D);
    }
  });

  it('uses annotation options while not configuring annotation as an inline chart plugin (only global plugin registration is supported as of annotation 3.0.1)', () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (component as any).rebuildForDataset(runtimeConfig);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const chartConfig = ((component as any).chart?.config ?? {}) as { plugins?: { id: string }[]; options?: { plugins?: { annotation?: { annotations?: Record<string, unknown> } } } };

    expect(chartConfig.plugins?.map(plugin => plugin.id)).toEqual(['kipDataChartZones', 'kipDataChartMarks']);
    expect(chartConfig.options?.plugins?.annotation?.annotations).toMatchObject({ averageLine: expect.any(Object) });
  });

  describe('an option changed while the chart runs', () => {
    /** Applies an option as the dialog does, once the chart is built. */
    const change = (changes: Partial<typeof DEFAULT_CONFIG>) => {
      options.set({ ...options(), ...changes });
      fixture.detectChanges();
    };
    const line = (label: string) => component.lineChartData.datasets.find(dataset => dataset.label === label);
    /** A size that follows the chart's, on a chart of 480 x 240 px. */
    const sized = (size: unknown) => typeof size === 'function' ? size({ chart: { width: 480, height: 240 } }) : size;
    const look = (label: string) => {
      const { order, pointRadius, borderWidth, fill } = line(label)!;
      return { order, pointRadius: sized(pointRadius), borderWidth: sized(borderWidth), fill };
    };
    const annotation = (name: string) =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (component.lineChartOptions.plugins as any).annotation.annotations[name];
    const reading = () => (component as unknown as { valueText: () => string }).valueText();

    beforeEach(() => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (component as any).rebuildForDataset(runtimeConfig);
    });

    it('shows the data points in place of the line, and brings the line back', () => {
      change({ showDataPoints: true });
      expect(look('value')).toMatchObject({ pointRadius: 2.5, borderWidth: 0 });

      change({ showDataPoints: false });
      expect(look('value')).toMatchObject({ pointRadius: 0, borderWidth: 5 });
    });

    it('keeps the data points on the value, smaller, while the moving average is the main series', () => {
      change({ trackAgainstAverage: true });
      change({ showDataPoints: true });
      change({ inverseYAxis: true });

      expect(look('average')).toEqual({ pointRadius: 0, borderWidth: 5, order: 0, fill: 'start' });
      expect(look('value')).toEqual({ pointRadius: 1.5, borderWidth: 0, order: 1, fill: false });
    });

    it('draws the moving average alone as the main series, with its reading, whatever the main series chosen', () => {
      change({ series: 'average' });
      live.next(point(2, 6));

      expect(component.lineChartData.datasets.map(dataset => dataset.label)).toEqual(['average']);
      expect(line('average')?.data).toEqual([{ x: 1, y: 4.5 }, { x: 2, y: 6.5 }]);
      expect(look('average')).toEqual({ pointRadius: 0, borderWidth: 5, order: 0, fill: 'start' });
      expect(reading()).toBe(formatNumber(6.5, 1));
    });

    it('draws the value alone as the main series, whatever the main series chosen', () => {
      change({ series: 'value', trackAgainstAverage: true });
      expect(look('value')).toMatchObject({ borderWidth: 5, order: 0 });
      expect(reading()).toBe(formatNumber(4, 1));
    });

    it('draws the moving average with its history, then with the new points', () => {
      change({ series: 'value' });
      expect(line('average')).toBeUndefined();

      change({ series: 'both' });
      live.next(point(2, 6));

      expect(line('average')?.data).toEqual([{ x: 1, y: 4.5 }, { x: 2, y: 6.5 }]);
    });

    it('leaves a gap where a consumption by distance has no number: the boat is stopped', () => {
      change({ series: 'value', convertUnitTo: 'l/nm' });
      live.next(point(2, 0));

      expect(line('value')?.data).toEqual([{ x: 1, y: 0.25 }, { x: 2, y: null }]);
      expect(reading()).toBe('--');
    });

    it('gives the reading the colour of the zone of the value, and the main line the zones it crosses', () => {
      const value = () => (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.value')!.style.color;
      expect([value(), typeof line('value')?.borderColor]).toEqual(['', 'string']);

      const meta = { zones: [{ state: 'alarm', lower: 5 }] } as unknown as IPathUpdate['meta'];
      pathUpdates.next({ ...emptyPathUpdate(), data: { value: 6, timestamp: new Date() }, state: 'alarm', meta });
      fixture.detectChanges();
      // The path is in its zone, but the point shown (4) is not yet.
      expect(value()).toBe('');

      live.next(point(2, 5.2));
      change({ trackAgainstAverage: true });

      expect(value()).toBe('var(--kip-zone-alarm-color)');
      expect(typeof line('average')?.borderColor).toBe('function');
      expect(typeof line('value')?.borderColor).toBe('string');

      change({ colorSeriesByZone: false });
      expect(typeof line('average')?.borderColor).toBe('string');
      expect(value()).toBe('var(--kip-zone-alarm-color)');
    });

    it('swaps the axes of the points when the chart turns vertical', () => {
      change({ verticalChart: true });

      expect(line('value')?.data).toEqual([{ x: 4, y: 1 }]);
    });

    it('gives the reading its new decimals at once', () => {
      change({ numDecimal: 3 });

      expect(reading()).toBe(formatNumber(4, 3));
    });

    it('keeps the average line as chosen when the next point arrives', () => {
      change({ showDatasetAverageValueLine: false });
      live.next(point(2, 6));
      expect(annotation('averageLine').display).toBe(false);

      change({ showDatasetAverageValueLine: true });
      expect(annotation('averageLine')).toMatchObject({ display: true, value: 6 });
      expect(annotation('averageLine').label.content()).toBe(formatNumber(6, 1));
    });

    it('draws three lines across the chart when the scale shows no number, else one at each number', () => {
      const ticks = () => {
        const scale = { min: 2, max: 10, ticks: [{ value: 2 }, { value: 4 }] };
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (component.lineChartOptions.scales as any).y.afterBuildTicks(scale);
        return scale.ticks.map(tick => tick.value);
      };
      expect(ticks()).toEqual([2, 6, 10]);

      change({ showYScale: true });
      expect(ticks()).toEqual([2, 4]);
    });
  });
});
