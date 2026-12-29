import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { WidgetDataDirective } from '../../widget-kit/runtime/widget-data.directive';
import { WidgetRuntimeDirective } from '../../widget-kit/runtime/widget-runtime.directive';
import { DEFAULT_CONFIG } from './widget-windtrends-chart.config';
import { DataService, FRESH_STALENESS, type IPathStaleness } from '../../core/data/data.service';
import { Subscription } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WidgetWindTrendsChartComponent } from './widget-windtrends-chart.component';
import { DatasetStreamService } from '../../core/history/dataset-stream.service';
import { UnitsService } from '../../core/data/units.service';

describe('WidgetWindTrendsChartComponent', () => {
  let component: WidgetWindTrendsChartComponent;
  let fixture: ComponentFixture<WidgetWindTrendsChartComponent>;
  const options = signal<object>(DEFAULT_CONFIG);

  beforeEach(async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const mockDatasetStream: any = {
      getDatasetConfig: () => null,
      getDataSourceInfo: () => null,
      datasets: signal(new Map()),
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const mockUnitsService: any = {
      convertToUnit: (_unit: string, value: number) => value,
      getSymbol: (unit: string) => unit,
    };

    options.set(DEFAULT_CONFIG);
    await TestBed.configureTestingModule({
      imports: [WidgetWindTrendsChartComponent],
      providers: [
        { provide: DatasetStreamService, useValue: mockDatasetStream },
        { provide: UnitsService, useValue: mockUnitsService },
        WidgetDataDirective,
        { provide: WidgetRuntimeDirective, useValue: { options } },
        { provide: DataService, useValue: {} },
      ]
    }).compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(WidgetWindTrendsChartComponent);
    component = fixture.componentInstance;
  });

  it('should be created', () => {
    expect(component).toBeTruthy();
  });

  it('masks the reading that is stale, not the other', () => {
    fixture.componentRef.setInput('id', 'wind-1');
    fixture.componentRef.setInput('type', 'widget-windtrends-chart');
    fixture.componentRef.setInput('theme', { contrast: '#fff', contrastDim: '#ccc', contrastDimmer: '#999' });
    fixture.detectChanges();
    const masked = () => {
      fixture.detectChanges();
      return [...fixture.nativeElement.querySelectorAll('.readout')].map(part => part.classList.contains('kip-stale-mask'));
    };
    const setStale = new Map<string, (staleness: IPathStaleness) => void>();
    vi.spyOn(component['streams'], 'observeDataset').mockImplementation((uuid, _next, onStaleness) => {
      setStale.set(uuid, onStaleness!);
      return new Subscription();
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const internals = component as any;
    internals.chart = { destroy: () => undefined };
    internals.dataSourceInfo = {};
    internals.startStreaming();

    const stale = { stale: true, since: null, lastValue: 90 };
    setStale.get('wind-1-twd')!(stale);
    expect(masked()).toEqual([false, true]);
    setStale.get('wind-1-twd')!(FRESH_STALENESS);
    setStale.get('wind-1-tws')!(stale);
    expect(masked()).toEqual([true, false]);

    internals.startStreaming();
    expect(masked()).toEqual([false, false]);
  });

  it('streams over the chosen time, one reading behind, without a legend', () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const testComponent = component as any;

    fixture.componentRef.setInput('theme', {
      background: '#000',
      contrast: '#fff',
      contrastDim: '#ccc',
      contrastDimmer: '#999'
    });

    testComponent.datasetConfig = { timeScaleFormat: 'Last 30 Minutes' };
    testComponent.dataSourceInfo = { maxDataPoints: 30, sampleTime: 15_000 };

    testComponent.setChartOptions();

    expect(testComponent.lineChartOptions.scales.y.type).toBe('realtime');
    expect(testComponent.lineChartOptions.plugins).toMatchObject({
      legend: { display: false },
      streaming: { duration: 30 * 60_000, delay: 15_000 }
    });
  });

  describe('dataset guards - prevents annotation plugin errors', () => {
    it('should validate that all datasets are properly initialized', () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const testComponent = component as any;

      // Mock chart with valid datasets (10 datasets with data arrays)
      testComponent.chart = {
        data: {
          datasets: Array(10).fill(null).map(() => ({ data: [] }))
        },
        destroy: () => {}
      };

      const isValid = testComponent.hasValidDatasets();
      expect(isValid).toBe(true);
    });

    it('should reject chart with fewer than 10 datasets', () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const testComponent = component as any;

      testComponent.chart = {
        data: {
          datasets: Array(5).fill(null).map(() => ({ data: [] }))
        },
        destroy: () => {}
      };

      const isValid = testComponent.hasValidDatasets();
      expect(isValid).toBe(false);
    });

    it('should reject chart with undefined dataset', () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const testComponent = component as any;

      testComponent.chart = {
        data: {
          datasets: Array(10).fill(null).map((_, i) => (
            i === 3 ? null : { data: [] }
          ))
        },
        destroy: () => {}
      };

      const isValid = testComponent.hasValidDatasets();
      expect(isValid).toBe(false);
    });

    it('should reject dataset without data array', () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const testComponent = component as any;

      testComponent.chart = {
        data: {
          datasets: Array(10).fill(null).map((_, i) => ({
            data: i === 5 ? null : []
          }))
        },
        destroy: () => {}
      };

      const isValid = testComponent.hasValidDatasets();
      expect(isValid).toBe(false);
    });
  });

  describe('pushRowsGeneric - safe dataset access', () => {
    it('should safely handle missing datasets without throwing', () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const testComponent = component as any;

      testComponent.chart = {
        data: {
          datasets: [
            { data: [] },
            // Intentionally missing datasets
          ]
        },
        destroy: () => {}
      };

      testComponent.transformRows = () => [{ x: 45, y: 100 }];

      // Should not throw
      expect(() => {
        testComponent.pushRowsGeneric([], 0, 'deg', false);
      }).not.toThrow();
    });

    it('should skip null datasets without throwing', () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const testComponent = component as any;

      testComponent.chart = {
        data: {
          datasets: [
            null,
            { data: [] },
            { data: [] },
            { data: [] },
            { data: [] },
            { data: [] },
            { data: [] },
            { data: [] },
            { data: [] },
            { data: [] },
          ]
        },
        destroy: () => {}
      };

      testComponent.transformRows = () => [{ x: 45, y: 100 }];

      // Should not throw
      expect(() => {
        testComponent.pushRowsGeneric([], 0, 'deg', false);
      }).not.toThrow();
    });
  });

  describe('look', () => {
    const theme = { contrast: '#fff', contrastDim: '#ccc', contrastDimmer: '#999', blue: '#00f', green: '#0f0', port: '#800', starboard: '#080', cardColor: '#000' };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const build = (config: object): any => {
      options.set({ ...DEFAULT_CONFIG, ...config });
      fixture.componentRef.setInput('id', 'wind');
      fixture.componentRef.setInput('type', 'widget-windtrends-chart');
      fixture.componentRef.setInput('theme', theme);
      fixture.detectChanges();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const testComponent = component as any;
      testComponent.createDatasets();
      return testComponent;
    };

    it('gives the chosen colour to the wind speed only', () => {
      const { datasets } = build({ color: 'green' }).lineChartData;

      expect(datasets[6].borderColor).toBe('#0f0');
      expect(datasets[1].borderColor).toBe('#fff');
    });

    it('draws the direction as a wave filled from its average, or leaves its place to the bars', () => {
      const wave = build({ directionStyle: 'wave' });
      wave.directionCenter = 205;
      wave.setDirectionFill();
      expect(wave.lineChartData.datasets[1]).toMatchObject({ hidden: false, fill: { value: 205 } });

      expect(build({ directionStyle: 'bars' }).lineChartData.datasets[1]).toMatchObject({ hidden: true, fill: false });
    });

    it.each([
      [355, 5, '+10°', 'starboard'],
      [5, 355, '−10°', 'port'],
      [100, 100.2, '0°', null],
    ])('shows how far the recent direction is from its average (%d to %d: %s)', (average, direction, text, side) => {
      const testComponent = build({});
      testComponent.lineChartData.datasets[2].data = [{ x: average, y: 0 }];
      testComponent.lineChartData.datasets[1].data = [{ x: direction, y: 0 }];
      testComponent.updateHeaderReadings();
      fixture.detectChanges();

      const pill = fixture.nativeElement.querySelector('.deviation') as HTMLElement;
      expect(pill.textContent?.trim()).toBe(text);
      expect(['port', 'starboard'].find(name => pill.classList.contains(name)) ?? null).toBe(side);
    });
  });

  describe('direction unwrapping across north', () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const row = (deg: number, ts: number): any => ({
      timestamp: ts,
      data: { value: deg, sma: deg, lastAverage: deg, lastMinimum: deg, lastMaximum: deg }
    });

    it('continues live points from the last drawn point, one point at a time', () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const testComponent = component as any;
      testComponent.chart = { data: { datasets: Array.from({ length: 10 }, () => ({ data: [] })) }, destroy: () => {} };

      for (const [i, deg] of [355, 359, 2, 358, 4].entries()) {
        testComponent.pushRowsGeneric([row(deg, i)], 0, 'deg', true);
      }

      const xs = (i: number) => testComponent.chart.data.datasets[i].data.map((p: { x: number }) => p.x);
      expect(xs(0)).toEqual([355, 359, 362, 358, 364]);
      expect(xs(2)).toEqual([355, 359, 362, 358, 364]);
    });

    it('starts an empty series on the same turn as the average', () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const testComponent = component as any;
      testComponent.chart = { data: { datasets: Array.from({ length: 10 }, () => ({ data: [] })) }, destroy: () => {} };
      testComponent.chart.data.datasets[2].data = [{ x: 361, y: 0 }];

      testComponent.pushRowsGeneric([row(3, 1)], 0, 'deg', true);

      expect(testComponent.chart.data.datasets[0].data[0].x).toBe(363);
      expect(testComponent.chart.data.datasets[2].data[1].x).toBe(363);
    });
  });
});
