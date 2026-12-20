import { TestBed, inject } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { signal } from '@angular/core';
import { DatasetStreamService, IDatasetServiceDatasetConfig, TimeScaleFormat } from './dataset-stream.service';
import { SettingsService } from './settings.service';
import { IAppConfig } from '../interfaces/app-settings.interfaces';
import { DataService, FRESH_STALENESS, IPathUpdate } from './data.service';
import { HistoryApiClientService } from './history-api-client.service';
import { IDataStreamLoss } from './connection-state-machine.service';
import { BehaviorSubject, firstValueFrom, of } from 'rxjs';


describe('DatasetStreamService', () => {
    let historyServiceMock: { getValues: ReturnType<typeof vi.fn> };
    let dataServiceMock: Partial<DataService> & { subscribePath: ReturnType<typeof vi.fn>; unsubscribePath: ReturnType<typeof vi.fn> };
    const dataStreamLost = signal<IDataStreamLoss>({ lost: false, since: null });

    beforeEach(() => {
        historyServiceMock = {
            getValues: vi.fn().mockName("HistoryApiClientService.getValues")
        };
        historyServiceMock.getValues.mockResolvedValue(null);

        const appSettingsMock: Partial<SettingsService> = {
            getDataSets: () => [],
            configUpgrade: signal(true),
            getAppConfig: () => ({ configVersion: 999 } as IAppConfig),
            getDashboardConfig: () => [],
            saveDataSets: () => undefined
        };

        dataServiceMock = {
            getPathUnitType: () => 'number',
            dataStreamLost: dataStreamLost.asReadonly(),
            subscribePath: vi.fn(() => of({ data: { value: 1, timestamp: null }, state: 'normal' as const, staleness: FRESH_STALENESS, meta: null })).mockName("DataService.subscribePath"),
            unsubscribePath: vi.fn().mockName("DataService.unsubscribePath")
        };

        TestBed.configureTestingModule({
            providers: [
                DatasetStreamService,
                { provide: SettingsService, useValue: appSettingsMock },
                { provide: DataService, useValue: dataServiceMock },
                { provide: HistoryApiClientService, useValue: historyServiceMock }
            ]
        });
        dataStreamLost.set({ lost: false, since: null });
    });

    it('should be created', inject([DatasetStreamService], (service: DatasetStreamService) => {
        expect(service).toBeTruthy();
    }));

    it('derives ~120 points per window for larger windows', inject([DatasetStreamService], (service: DatasetStreamService) => {
        const mk = (timeScaleFormat: TimeScaleFormat, period: number) => ({
            uuid: 'ds-1',
            path: 'navigation.speedThroughWater',
            pathSource: 'test',
            baseUnit: 'number',
            timeScaleFormat,
            period,
            label: 'test'
        });

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const lastMinute = (service as any).createDataSourceConfiguration(mk('Last Minute', 1));
        expect(lastMinute.maxDataPoints).toBe(120);
        expect(lastMinute.sampleTime).toBe(500);
        expect(lastMinute.smoothingPeriod).toBe(30);

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const lastFive = (service as any).createDataSourceConfiguration(mk('Last 5 Minutes', 1));
        expect(lastFive.maxDataPoints).toBe(120);
        expect(lastFive.sampleTime).toBe(2500);
        expect(lastFive.smoothingPeriod).toBe(30);

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const sixtyHours = (service as any).createDataSourceConfiguration(mk('hour', 60));
        expect(sixtyHours.maxDataPoints).toBe(120);
        expect(sixtyHours.sampleTime).toBe(1800000);
        expect(sixtyHours.smoothingPeriod).toBe(30);
    }));

    it('enforces a minimum sampling interval for very small windows', inject([DatasetStreamService], (service: DatasetStreamService) => {
        const ds = {
            uuid: 'ds-2',
            path: 'navigation.headingTrue',
            pathSource: 'test',
            baseUnit: 'number',
            timeScaleFormat: 'second' as const,
            period: 1,
            label: 'test'
        };

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const cfg = (service as any).createDataSourceConfiguration(ds);
        expect(cfg.sampleTime).toBe(100);
        expect(cfg.maxDataPoints).toBe(10);
        expect(cfg.smoothingPeriod).toBe(2);
    }));

    it('uses the sampling interval of the dataset when it has one', inject([DatasetStreamService], (service: DatasetStreamService) => {
        const ds = {
            uuid: 'ds-3',
            path: 'navigation.speedOverGround',
            pathSource: 'test',
            baseUnit: 'm/s',
            timeScaleFormat: 'minute' as const,
            period: 0.2,
            label: 'test',
            sampleTime: 500
        };

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const cfg = (service as any).createDataSourceConfiguration(ds);
        expect(cfg.sampleTime).toBe(500);
        expect(cfg.maxDataPoints).toBe(24);
    }));

    it('skips history seeding when sampleTime is below one second', inject([DatasetStreamService], async (service: DatasetStreamService) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        expect((service as any).shouldSeedHistory(999)).toBe(false);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        expect((service as any).shouldSeedHistory(1000)).toBe(true);

        const config = {
            uuid: 'ds-sec-1',
            path: 'navigation.headingTrue',
            pathSource: 'test',
            baseUnit: 'number',
            timeScaleFormat: 'second' as const,
            period: 1,
            label: 'test-sec'
        };

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (service as any)._svcDatasetConfigs = [config];
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await (service as any).start(config.uuid);

        expect(historyServiceMock.getValues).not.toHaveBeenCalled();
        service.ngOnDestroy();
    }));

    it('passes history resolution in seconds when seeding history', inject([DatasetStreamService], async (service: DatasetStreamService) => {
        historyServiceMock.getValues.mockClear();
        historyServiceMock.getValues.mockResolvedValue({
            context: 'vessels.self',
            range: {
                from: '2026-02-16T00:00:00.000Z',
                to: '2026-02-16T00:05:00.000Z'
            },
            values: [],
            data: []
        });

        const config = {
            uuid: 'ds-last-5',
            path: 'navigation.speedThroughWater',
            pathSource: 'test',
            baseUnit: 'number',
            timeScaleFormat: 'Last 5 Minutes' as const,
            period: 1,
            label: 'test-last-5'
        };

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (service as any)._svcDatasetConfigs = [config];
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await (service as any).start(config.uuid);

        expect(historyServiceMock.getValues).toHaveBeenCalled();
        const request = (vi.mocked(historyServiceMock.getValues).mock.lastCall?.[0] ?? {}) as {
            resolution: number;
        };
        // Last 5 Minutes resolves to sampleTime=2500ms, therefore history resolution=3s
        expect(request.resolution).toBe(3);
        service.ngOnDestroy();
    }));

    it('sends a specific dataset source with each history aggregation', inject([DatasetStreamService], async (service: DatasetStreamService) => {
        historyServiceMock.getValues.mockClear();
        const config = {
            uuid: 'ds-source-can0-115',
            path: 'self.navigation.speedThroughWater',
            pathSource: 'can0.115',
            baseUnit: 'number',
            timeScaleFormat: 'Last 5 Minutes' as const,
            period: 1,
            label: 'test-source'
        };

        const internals = service as unknown as { _svcDatasetConfigs: unknown[]; start(uuid: string): Promise<void> };
        internals._svcDatasetConfigs = [config];
        await internals.start(config.uuid);

        const request = (vi.mocked(historyServiceMock.getValues).mock.lastCall?.[0] ?? {}) as { paths: string };
        const specs = request.paths.split(',');
        expect(specs.map(spec => spec.split('|')[0].split(':')[1])).toEqual(['sma', 'avg', 'min', 'max']);
        expect(specs.every(spec => spec.endsWith('|can0.115'))).toBe(true);
        service.ngOnDestroy();
    }));

    it('sends no source for the default dataset source', inject([DatasetStreamService], async (service: DatasetStreamService) => {
        historyServiceMock.getValues.mockClear();
        const config = {
            uuid: 'ds-source-default',
            path: 'self.navigation.speedThroughWater',
            pathSource: 'default',
            baseUnit: 'number',
            timeScaleFormat: 'Last 5 Minutes' as const,
            period: 1,
            label: 'test-source'
        };

        const internals = service as unknown as { _svcDatasetConfigs: unknown[]; start(uuid: string): Promise<void> };
        internals._svcDatasetConfigs = [config];
        await internals.start(config.uuid);

        const request = (vi.mocked(historyServiceMock.getValues).mock.lastCall?.[0] ?? {}) as { paths: string };
        expect(request.paths.split(',')).toHaveLength(4);
        expect(request.paths).not.toContain('|');
        service.ngOnDestroy();
    }));

    it('hydrates dataSource history from seeded history datapoints', inject([DatasetStreamService], async (service: DatasetStreamService) => {
        historyServiceMock.getValues.mockClear();
        historyServiceMock.getValues.mockResolvedValue({
            context: 'vessels.self',
            range: {
                from: '2026-02-16T00:00:00.000Z',
                to: '2026-02-16T00:05:00.000Z'
            },
            values: [
                { path: 'navigation.speedThroughWater', method: 'avg' }
            ],
            data: [
                ['2026-02-16T00:00:00.000Z', 2],
                ['2026-02-16T00:01:00.000Z', 4],
                ['2026-02-16T00:02:00.000Z', 6]
            ]
        });

        const config = {
            uuid: 'ds-hydrate-history',
            path: 'navigation.speedThroughWater',
            pathSource: 'test',
            baseUnit: 'number',
            timeScaleFormat: 'Last 5 Minutes' as const,
            period: 1,
            label: 'test-hydrate-history'
        };

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (service as any)._svcDatasetConfigs = [config];
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await (service as any).start(config.uuid);

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const dataSource = (service as any)._svcDataSource.find((entry: {
            uuid: string;
        }) => entry.uuid === config.uuid);
        expect(dataSource).toBeTruthy();
        expect(dataSource.historicalData[0]).toBe(2);
        expect(dataSource.historicalData[1]).toBe(4);
        expect(dataSource.historicalData[2]).toBe(6);

        service.ngOnDestroy();
    }));

    it('recomputes SMA locally for seeded history before live updates', inject([DatasetStreamService], async (service: DatasetStreamService) => {
        historyServiceMock.getValues.mockClear();
        historyServiceMock.getValues.mockResolvedValue({
            context: 'vessels.self',
            range: {
                from: '2026-02-16T00:00:00.000Z',
                to: '2026-02-16T00:05:00.000Z'
            },
            values: [
                { path: 'navigation.speedThroughWater', method: 'sma' },
                { path: 'navigation.speedThroughWater', method: 'avg' },
                { path: 'navigation.speedThroughWater', method: 'min' },
                { path: 'navigation.speedThroughWater', method: 'max' }
            ],
            // Intentionally make returned SMA equal to value to emulate backend/provider behavior
            // that collapses the historical SMA column.
            data: [
                ['2026-02-16T00:00:00.000Z', 2, 2, 2, 2],
                ['2026-02-16T00:01:00.000Z', 4, 4, 4, 4],
                ['2026-02-16T00:02:00.000Z', 6, 6, 6, 6]
            ]
        });

        const config = {
            uuid: 'ds-seeded-sma',
            path: 'navigation.speedThroughWater',
            pathSource: 'test',
            baseUnit: 'number',
            timeScaleFormat: 'Last 5 Minutes' as const,
            period: 1,
            label: 'test-seeded-sma'
        };

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (service as any)._svcDatasetConfigs = [config];
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await (service as any).start(config.uuid);

        const batchOrLive = await firstValueFrom(service.getDatasetBatchThenLiveObservable(config.uuid)!);
        expect(Array.isArray(batchOrLive)).toBe(true);
        const batch = batchOrLive as unknown as {
            data: {
                value: number;
                sma: number;
            };
        }[];

        // First 3 points are seeded history values (a first live point is emitted afterwards).
        expect(batch[0].data.value).toBe(2);
        expect(batch[1].data.value).toBe(4);
        expect(batch[2].data.value).toBe(6);

        // Local SMA recomputation should be [2, 3, 4], not [2, 4, 6].
        expect(batch[0].data.sma).toBe(2);
        expect(batch[1].data.sma).toBe(3);
        expect(batch[2].data.sma).toBe(4);

        service.ngOnDestroy();
    }));

    it('continues startup in live mode when history seeding throws', inject([DatasetStreamService], async (service: DatasetStreamService) => {
        historyServiceMock.getValues.mockClear();
        historyServiceMock.getValues.mockRejectedValue(new Error('History backend failure'));

        const config = {
            uuid: 'ds-live-fallback',
            path: 'navigation.speedOverGround',
            pathSource: 'test',
            baseUnit: 'number',
            timeScaleFormat: 'Last 5 Minutes' as const,
            period: 1,
            label: 'test-live-fallback'
        };

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (service as any)._svcDatasetConfigs = [config];

        await expect(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (service as any).start(config.uuid)).resolves.not.toThrow();

        // Data source should still be active for live updates
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const dataSource = (service as any)._svcDataSource.find((entry: {
            uuid: string;
        }) => entry.uuid === config.uuid);
        expect(dataSource).toBeTruthy();
        expect(dataSource.pathObserverSubscription.closed).toBe(false);

        service.ngOnDestroy();
    }));

    it('releases the DataService registration when a dataset is stopped', inject([DatasetStreamService], async (service: DatasetStreamService) => {
        const config = {
            uuid: 'ds-stop-release',
            path: 'navigation.speedThroughWater',
            pathSource: 'test-source',
            baseUnit: 'number',
            timeScaleFormat: 'Last 5 Minutes' as const,
            period: 1,
            label: 'test-stop-release'
        };

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (service as any)._svcDatasetConfigs = [config];
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await (service as any).start(config.uuid);

        expect(dataServiceMock.unsubscribePath).not.toHaveBeenCalled();

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (service as any).stop(config.uuid);

        expect(dataServiceMock.unsubscribePath).toHaveBeenCalledWith('navigation.speedThroughWater', 'test-source');
    }));

    it('does not release someone else\'s registration or leak one when stop() races a pending history seed', inject([DatasetStreamService], async (service: DatasetStreamService) => {
        let resolveHistory: (value: unknown) => void;
        historyServiceMock.getValues.mockImplementation(() => new Promise(resolve => { resolveHistory = resolve; }));

        const config = {
            uuid: 'ds-race',
            path: 'navigation.speedThroughWater',
            pathSource: 'race-source',
            baseUnit: 'number',
            timeScaleFormat: 'Last 5 Minutes' as const,
            period: 1,
            label: 'test-race'
        };

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (service as any)._svcDatasetConfigs = [config];
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const startPromise = (service as any).start(config.uuid);

        // stop() runs while start() is still awaiting the history response: the
        // dataSource entry exists (path/pathSource are already set) but
        // DataService.subscribePath() has not been called yet.
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (service as any).stop(config.uuid);

        expect(dataServiceMock.unsubscribePath).not.toHaveBeenCalled();

        resolveHistory!({ context: 'vessels.self', range: { from: '2026-01-01T00:00:00.000Z', to: '2026-01-01T00:00:00.000Z' }, values: [], data: [] });
        await startPromise;

        // start()'s continuation must not resurrect a registration for an already-stopped
        // dataset - that registration would never get released, reintroducing the leak.
        expect(dataServiceMock.subscribePath).not.toHaveBeenCalled();
        expect(dataServiceMock.unsubscribePath).not.toHaveBeenCalled();
    }));

    it('sets dataset stats only on final history datapoint using datapoint values', inject([DatasetStreamService], (service: DatasetStreamService) => {
        const response = {
            context: 'vessels.self',
            range: {
                from: '2026-02-16T00:00:00.000Z',
                to: '2026-02-16T00:03:00.000Z'
            },
            values: [
                { path: 'navigation.speedThroughWater', method: 'avg' },
                { path: 'navigation.speedThroughWater', method: 'min' },
                { path: 'navigation.speedThroughWater', method: 'max' }
            ],
            data: [
                ['2026-02-16T00:00:00.000Z', 2, 50, 80],
                ['2026-02-16T00:01:00.000Z', 4, 55, 85],
                ['2026-02-16T00:02:00.000Z', 6, 60, 90]
            ]
        };

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const datapoints = (service as any).convertHistoryToDatapoints(response, 'number', 'scalar');

        expect(datapoints.length).toBe(3);
        expect(datapoints[0].data.lastAverage).toBeNull();
        expect(datapoints[0].data.lastMinimum).toBeNull();
        expect(datapoints[0].data.lastMaximum).toBeNull();
        expect(datapoints[1].data.lastAverage).toBeNull();
        expect(datapoints[1].data.lastMinimum).toBeNull();
        expect(datapoints[1].data.lastMaximum).toBeNull();

        // Must be computed from datapoint.value series [2,4,6], not min/max columns.
        expect(datapoints[2].data.lastAverage).toBe(4);
        expect(datapoints[2].data.lastMinimum).toBe(2);
        expect(datapoints[2].data.lastMaximum).toBe(6);
    }));

    it('maps history method average as avg for datapoint value extraction', inject([DatasetStreamService], (service: DatasetStreamService) => {
        const response = {
            context: 'vessels.self',
            range: {
                from: '2026-02-16T00:00:00.000Z',
                to: '2026-02-16T00:03:00.000Z'
            },
            values: [
                { path: 'environment.wind.angleApparent', method: 'average' }
            ],
            data: [
                ['2026-02-16T00:00:00.000Z', 0.5],
                ['2026-02-16T00:01:00.000Z', 0.6]
            ]
        };

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const datapoints = (service as any).convertHistoryToDatapoints(response, 'number', 'scalar');

        expect(datapoints.length).toBe(2);
        expect(datapoints[0].data.value).toBe(0.5);
        expect(datapoints[1].data.value).toBe(0.6);
    }));

    it('uses circular stats for final history datapoint in rad direction domain', inject([DatasetStreamService], (service: DatasetStreamService) => {
        const response = {
            context: 'vessels.self',
            range: {
                from: '2026-02-16T00:00:00.000Z',
                to: '2026-02-16T00:03:00.000Z'
            },
            values: [
                { path: 'environment.wind.angleTrueWater', method: 'avg' }
            ],
            data: [
                ['2026-02-16T00:00:00.000Z', 6.19591884457987], // 355°
                ['2026-02-16T00:01:00.000Z', 0.08726646259971647], // 5°
                ['2026-02-16T00:02:00.000Z', 0.05235987755982989] // 3°
            ]
        };

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const datapoints = (service as any).convertHistoryToDatapoints(response, 'rad', 'direction');

        expect(datapoints.length).toBe(3);
        expect(datapoints[0].data.lastAverage).toBeNull();
        expect(datapoints[1].data.lastAverage).toBeNull();

        const final = datapoints[2].data;
        expect(final.lastAverage).toBeCloseTo(0.0174959160, 6); // circular mean (~1.0024°)
        expect(final.lastMinimum).toBeCloseTo(6.1959188446, 6); // 355°
        expect(final.lastMaximum).toBeCloseTo(0.0872664626, 6); // 5°
    }));

    it('treats the advancedwind wind-shift path as a signed angle, while its fast/slow trend siblings stay compass directions (#1070)', inject([DatasetStreamService], (service: DatasetStreamService) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const resolve = (path: string, unit: string) => (service as any).resolveAngleDomain(path, unit);

        // advancedwind publishes the wind SHIFT (fast−slow delta) in −π..π; it must keep its sign
        // instead of wrapping into the 0..2π compass domain (the #1070 discontinuity).
        expect(resolve('self.environment.wind.directionTrue.trend.shift', 'rad')).toBe('signed');
        // The .fast/.slow trend averages are absolute compass directions and must NOT be signed.
        expect(resolve('self.environment.wind.directionTrue.trend.fast', 'rad')).toBe('direction');
        expect(resolve('self.environment.wind.directionTrue.trend.slow', 'rad')).toBe('direction');
    }));

    it('still starts the remaining datasets when an already started one is removed during startup', inject([DatasetStreamService], async (service: DatasetStreamService) => {
        const makeConfig = (uuid: string): IDatasetServiceDatasetConfig => ({
            uuid,
            path: `navigation.${uuid}`,
            pathSource: 'default',
            baseUnit: 'number',
            timeScaleFormat: 'minute',
            period: 10,
            label: uuid
        });
        const privateApi = service as unknown as { _svcDatasetConfigs: IDatasetServiceDatasetConfig[]; startAll: () => Promise<void> };
        privateApi._svcDatasetConfigs = [makeConfig('orphan'), makeConfig('second'), makeConfig('third')];

        const started = privateApi.startAll();
        service.remove('orphan', false);
        await started;

        expect(service.getDataSourceInfo('orphan')).toBeUndefined();
        expect(service.getDataSourceInfo('second')).toBeDefined();
        expect(service.getDataSourceInfo('third')).toBeDefined();
    }));

    it('keeps a started dataset streaming when a not-yet-started dataset is removed', inject([DatasetStreamService], async (service: DatasetStreamService) => {
        const makeConfig = (uuid: string): IDatasetServiceDatasetConfig => ({
            uuid,
            path: `navigation.${uuid}`,
            pathSource: 'default',
            baseUnit: 'number',
            timeScaleFormat: 'minute',
            period: 10,
            label: uuid
        });
        const privateApi = service as unknown as { _svcDatasetConfigs: IDatasetServiceDatasetConfig[]; startAll: () => Promise<void> };
        privateApi._svcDatasetConfigs = [makeConfig('owned'), makeConfig('orphan')];

        const started = privateApi.startAll(); // 'owned' is seeding, 'orphan' has not started
        service.remove('orphan', false);
        await started;

        const owned$ = service.getDatasetObservable('owned');
        expect(owned$).not.toBeNull();
        const datapoint = await firstValueFrom(owned$!);
        expect(datapoint.data.value).toBe(1);
        expect(service.getDataSourceInfo('orphan')).toBeUndefined();
    }));

    it('leaves a gap while the value is stale or has no reading, and resumes on the next reading', inject([DatasetStreamService], async (service: DatasetStreamService) => {
        vi.useFakeTimers();
        const fresh = (value: number): IPathUpdate => ({ data: { value, timestamp: null }, state: 'normal', staleness: FRESH_STALENESS, meta: null });
        const path$ = new BehaviorSubject<IPathUpdate>(fresh(4));
        dataServiceMock.subscribePath.mockReturnValue(path$.asObservable());
        const config: IDatasetServiceDatasetConfig = {
            uuid: 'ds-stale',
            path: 'navigation.speedOverGround',
            pathSource: 'default',
            baseUnit: 'number',
            timeScaleFormat: 'minute',
            period: 10,
            label: 'ds-stale'
        };
        const privateApi = service as unknown as {
            _svcDatasetConfigs: IDatasetServiceDatasetConfig[];
            start: (uuid: string) => Promise<void>;
            _svcDataSource: { uuid: string; historicalData: number[]; sampleTime: number }[];
        };
        privateApi._svcDatasetConfigs = [config];
        await privateApi.start(config.uuid);
        const dataSource = privateApi._svcDataSource.find(entry => entry.uuid === config.uuid)!;
        const tick = () => vi.advanceTimersByTimeAsync(dataSource.sampleTime);

        await tick();
        const beforeStale = dataSource.historicalData.length;

        path$.next({ data: { value: null, timestamp: null }, state: 'normal', staleness: { stale: true, since: new Date(), lastValue: null }, meta: null });
        await tick();
        await tick();
        expect(dataSource.historicalData.length).toBe(beforeStale);

        path$.next(fresh(6));
        await tick();
        expect(dataSource.historicalData.at(-1)).toBe(6);

        // A sensor null (no reading) is a gap too, not a repeat of the last value.
        const beforeNull = dataSource.historicalData.length;
        path$.next({ data: { value: null, timestamp: null }, state: 'normal', staleness: FRESH_STALENESS, meta: null });
        await tick();
        await tick();
        expect(dataSource.historicalData.length).toBe(beforeNull);

        path$.next(fresh(7));
        await tick();
        expect(dataSource.historicalData.at(-1)).toBe(7);

        service.ngOnDestroy();
        vi.useRealTimers();
    }));

    it('stops adding datapoints while KIP has lost its data stream', inject([DatasetStreamService], async (service: DatasetStreamService) => {
        vi.useFakeTimers();
        const config: IDatasetServiceDatasetConfig = {
            uuid: 'ds-loss',
            path: 'navigation.speedOverGround',
            pathSource: 'default',
            baseUnit: 'number',
            timeScaleFormat: 'minute',
            period: 10,
            label: 'ds-loss'
        };
        const privateApi = service as unknown as {
            _svcDatasetConfigs: IDatasetServiceDatasetConfig[];
            start: (uuid: string) => Promise<void>;
            _svcDataSource: { uuid: string; historicalData: number[]; sampleTime: number }[];
        };
        privateApi._svcDatasetConfigs = [config];
        await privateApi.start(config.uuid);
        const dataSource = privateApi._svcDataSource.find(entry => entry.uuid === config.uuid)!;
        const tick = () => vi.advanceTimersByTimeAsync(dataSource.sampleTime);
        await tick();
        const beforeLoss = dataSource.historicalData.length;

        dataStreamLost.set({ lost: true, since: new Date() });
        await tick();
        await tick();
        expect(dataSource.historicalData.length).toBe(beforeLoss);

        dataStreamLost.set({ lost: false, since: null });
        await tick();
        expect(dataSource.historicalData.length).toBe(beforeLoss + 1);

        service.ngOnDestroy();
        vi.useRealTimers();
    }));

    it('saves the dataset list once for the datasets created together', inject([DatasetStreamService, SettingsService], async (service: DatasetStreamService, settings: SettingsService) => {
        vi.useFakeTimers();
        const save = vi.spyOn(settings, 'saveDataSets');

        service.create('navigation.speedOverGround', 'default', 'minute', 0.2, 'a', true, false, 'a', 500);
        service.create('navigation.speedThroughWater', 'default', 'minute', 0.2, 'b', true, false, 'b', 500);
        service.create('navigation.headingTrue', 'default', 'minute', 0.2, 'c', false, false, 'c', 500);
        expect(save).not.toHaveBeenCalled();

        await vi.advanceTimersByTimeAsync(500);
        expect(save).toHaveBeenCalledOnce();
        expect(save.mock.calls[0][0].map(config => config.uuid)).toEqual(['a', 'b', 'c']);

        service.ngOnDestroy();
        vi.useRealTimers();
    }));

    it('writes a pending save when the service is destroyed', inject([DatasetStreamService, SettingsService], (service: DatasetStreamService, settings: SettingsService) => {
        vi.useFakeTimers();
        const save = vi.spyOn(settings, 'saveDataSets');

        service.create('navigation.speedOverGround', 'default', 'minute', 0.2, 'a', true, false, 'a', 500);
        service.ngOnDestroy();

        expect(save).toHaveBeenCalledOnce();
        vi.useRealTimers();
    }));
});
