import { TestBed, inject } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { signal } from '@angular/core';
import { DatasetStreamService, IDatasetServiceDatapoint, IDatasetServiceDatasetConfig, IDatasetServiceDataSourceInfo } from './dataset-stream.service';
import type { TimeScaleFormat } from './time-scale.util';
import { TDatasetSpec, WidgetDatasetOrchestratorService } from './widget-dataset-orchestrator.service';
import { DataService, FRESH_STALENESS, IPathUpdate } from '../data/data.service';
import { HistoryApiClientService } from './history-api-client.service';
import { IDataStreamLoss } from '../signalk/connection-state-machine.service';
import { BehaviorSubject, firstValueFrom, NEVER, of } from 'rxjs';


interface IInternals {
    samplingOf(config: IDatasetServiceDatasetConfig): IDatasetServiceDataSourceInfo;
    start(config: IDatasetServiceDatasetConfig): Promise<void>;
    stop(uuid: string): void;
    resolveAngleDomain(path: string, unit: string): string;
}
const internals = (service: DatasetStreamService) => service as unknown as IInternals;
const samplingOf = (service: DatasetStreamService, config: IDatasetServiceDatasetConfig) => internals(service).samplingOf(config);
const start = (service: DatasetStreamService, config: IDatasetServiceDatasetConfig) => internals(service).start(config);
const stop = (service: DatasetStreamService, uuid: string) => internals(service).stop(uuid);
/** The datapoints a dataset holds. */
const pointsOf = async (service: DatasetStreamService, uuid: string) =>
    await firstValueFrom(service.getDatasetBatchThenLiveObservable(uuid)!) as IDatasetServiceDatapoint[];

describe('DatasetStreamService', () => {
    let historyServiceMock: { getValues: ReturnType<typeof vi.fn> };
    let dataServiceMock: Partial<DataService> & { subscribePath: ReturnType<typeof vi.fn>; unsubscribePath: ReturnType<typeof vi.fn> };
    const dataStreamLost = signal<IDataStreamLoss>({ lost: false, since: null });
    const wanted = signal<TDatasetSpec[]>([]);

    beforeEach(() => {
        historyServiceMock = {
            getValues: vi.fn().mockName("HistoryApiClientService.getValues")
        };
        historyServiceMock.getValues.mockResolvedValue(null);

        dataServiceMock = {
            getPathUnitType: () => 'number',
            dataStreamLost: dataStreamLost.asReadonly(),
            subscribePath: vi.fn(() => of({ data: { value: 1, timestamp: null }, state: 'normal' as const, staleness: FRESH_STALENESS, meta: null })).mockName("DataService.subscribePath"),
            unsubscribePath: vi.fn().mockName("DataService.unsubscribePath")
        };

        TestBed.configureTestingModule({
            providers: [
                DatasetStreamService,
                { provide: WidgetDatasetOrchestratorService, useValue: { wanted } },
                { provide: DataService, useValue: dataServiceMock },
                { provide: HistoryApiClientService, useValue: historyServiceMock }
            ]
        });
        dataStreamLost.set({ lost: false, since: null });
        wanted.set([]);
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

        const lastMinute = samplingOf(service, mk('Last Minute', 1));
        expect(lastMinute.maxDataPoints).toBe(120);
        expect(lastMinute.sampleTime).toBe(500);
        expect(lastMinute.smoothingPeriod).toBe(30);

        const lastFive = samplingOf(service, mk('Last 5 Minutes', 1));
        expect(lastFive.maxDataPoints).toBe(120);
        expect(lastFive.sampleTime).toBe(2500);
        expect(lastFive.smoothingPeriod).toBe(30);

        const sixtyHours = samplingOf(service, mk('hour', 60));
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

        const cfg = samplingOf(service, ds);
        expect(cfg.sampleTime).toBe(100);
        expect(cfg.maxDataPoints).toBe(10);
        expect(cfg.smoothingPeriod).toBe(2);
    }));

    it('uses the smoothing of the dataset when it has one', inject([DatasetStreamService], (service: DatasetStreamService) => {
        const ds = {
            uuid: 'ds-4', path: 'environment.wind.directionTrue', pathSource: 'test', baseUnit: 'rad',
            timeScaleFormat: 'Last 30 Minutes' as const, period: 30, label: 'test', smoothingPeriod: 4
        };

        expect(samplingOf(service, ds)).toEqual({ sampleTime: 15000, maxDataPoints: 120, smoothingPeriod: 4 });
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

        const cfg = samplingOf(service, ds);
        expect(cfg.sampleTime).toBe(500);
        expect(cfg.maxDataPoints).toBe(24);
    }));

    it('skips history seeding when sampleTime is below one second', inject([DatasetStreamService], async (service: DatasetStreamService) => {
        const config = {
            uuid: 'ds-sec-1',
            path: 'navigation.headingTrue',
            pathSource: 'test',
            baseUnit: 'number',
            timeScaleFormat: 'second' as const,
            period: 1,
            label: 'test-sec'
        };
        await start(service, config);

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
        await start(service, config);

        expect(historyServiceMock.getValues).toHaveBeenCalled();
        const request = (vi.mocked(historyServiceMock.getValues).mock.lastCall?.[0] ?? {}) as {
            resolution: number;
        };
        // Last 5 Minutes resolves to sampleTime=2500ms, therefore history resolution=3s
        expect(request.resolution).toBe(3);
        service.ngOnDestroy();
    }));

    it('reads the averages of the path of the dataset, from its source', inject([DatasetStreamService], async (service: DatasetStreamService) => {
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

        await start(service, config);

        const request = (vi.mocked(historyServiceMock.getValues).mock.lastCall?.[0] ?? {}) as { paths: string };
        expect(request.paths).toBe('navigation.speedThroughWater:avg|can0.115');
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

        await start(service, config);

        const request = (vi.mocked(historyServiceMock.getValues).mock.lastCall?.[0] ?? {}) as { paths: string };
        expect(request.paths).toBe('navigation.speedThroughWater:avg');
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
        await start(service, config);

        expect((await pointsOf(service, config.uuid)).slice(0, 3).map(point => point.data.value)).toEqual([2, 4, 6]);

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
                { path: 'navigation.speedThroughWater', method: 'avg' }
            ],
            data: [
                ['2026-02-16T00:00:00.000Z', 2],
                ['2026-02-16T00:01:00.000Z', 4],
                ['2026-02-16T00:02:00.000Z', 6]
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
        await start(service, config);

        const batch = await pointsOf(service, config.uuid);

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

        await expect(
        start(service, config)).resolves.not.toThrow();

        // It records live values.
        expect((await pointsOf(service, config.uuid)).map(point => point.data.value)).toEqual([1]);
        expect(dataServiceMock.unsubscribePath).not.toHaveBeenCalled();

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
        await start(service, config);

        expect(dataServiceMock.unsubscribePath).not.toHaveBeenCalled();

        stop(service, config.uuid);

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
        const startPromise = start(service, config);

        // stop() runs while start() is still awaiting the history response: the
        // dataSource entry exists (path/pathSource are already set) but
        // DataService.subscribePath() has not been called yet.
        stop(service, config.uuid);

        expect(dataServiceMock.unsubscribePath).not.toHaveBeenCalled();

        resolveHistory!({ context: 'vessels.self', range: { from: '2026-01-01T00:00:00.000Z', to: '2026-01-01T00:00:00.000Z' }, values: [], data: [] });
        await startPromise;

        // start()'s continuation must not resurrect a registration for an already-stopped
        // dataset - that registration would never get released, reintroducing the leak.
        expect(dataServiceMock.subscribePath).not.toHaveBeenCalled();
        expect(dataServiceMock.unsubscribePath).not.toHaveBeenCalled();
    }));

    it('uses circular statistics for an angle', inject([DatasetStreamService], async (service: DatasetStreamService) => {
        dataServiceMock.subscribePath.mockReturnValue(NEVER);
        historyServiceMock.getValues.mockResolvedValue({
            context: 'vessels.self',
            range: { from: '2026-02-16T00:00:00.000Z', to: '2026-02-16T00:03:00.000Z' },
            values: [{ path: 'environment.wind.directionTrue', method: 'avg' }],
            data: [
                ['2026-02-16T00:00:00.000Z', 6.19591884457987], // 355°
                ['2026-02-16T00:01:00.000Z', null],
                ['2026-02-16T00:02:00.000Z', 0.08726646259971647], // 5°
                ['2026-02-16T00:03:00.000Z', 0.05235987755982989] // 3°
            ]
        });
        await start(service, {
            uuid: 'ds-angle', path: 'environment.wind.directionTrue', pathSource: 'default', baseUnit: 'rad',
            timeScaleFormat: 'Last 5 Minutes', period: 1, label: 'ds-angle'
        });

        const points = await pointsOf(service, 'ds-angle');
        expect(points).toHaveLength(3);
        const final = points[2];
        expect(final.timestamp).toBe(Date.parse('2026-02-16T00:03:00.000Z'));
        expect(final.data.lastAverage).toBeCloseTo(0.0174959160, 6); // circular mean (~1.0024°)
        expect(final.data.lastMinimum).toBeCloseTo(6.1959188446, 6); // 355°
        expect(final.data.lastMaximum).toBeCloseTo(0.0872664626, 6); // 5°
        service.ngOnDestroy();
    }));

    it('treats the advancedwind wind-shift path as a signed angle, while its fast/slow trend siblings stay compass directions (#1070)', inject([DatasetStreamService], (service: DatasetStreamService) => {
        const resolve = (path: string, unit: string) => internals(service).resolveAngleDomain(path, unit);

        // advancedwind publishes the wind SHIFT (fast−slow delta) in −π..π; it must keep its sign
        // instead of wrapping into the 0..2π compass domain (the #1070 discontinuity).
        expect(resolve('self.environment.wind.directionTrue.trend.shift', 'rad')).toBe('signed');
        // The .fast/.slow trend averages are absolute compass directions and must NOT be signed.
        expect(resolve('self.environment.wind.directionTrue.trend.fast', 'rad')).toBe('direction');
        expect(resolve('self.environment.wind.directionTrue.trend.slow', 'rad')).toBe('direction');
    }));

    describe('following the datasets the widgets want', () => {
        const spec = (uuid: string, extra: Partial<TDatasetSpec> = {}): TDatasetSpec => ({
            uuid, path: `navigation.${uuid}`, pathSource: 'default', timeScaleFormat: 'minute', period: 10, label: uuid, ...extra
        });

        it('starts those wanted, stops those no longer wanted, starts again a changed one and keeps the others', inject([DatasetStreamService], async (service: DatasetStreamService) => {
            wanted.set([spec('kept'), spec('changed'), spec('gone')]);
            await service.waitUntilReady();
            const kept = service.getDatasetConfig('kept');
            const keptEnded = vi.fn();
            const changedEnded = vi.fn();
            service.getDatasetBatchThenLiveObservable('kept')!.subscribe({ complete: keptEnded });
            service.getDatasetBatchThenLiveObservable('changed')!.subscribe({ complete: changedEnded });

            wanted.set([spec('kept'), spec('changed', { period: 30 }), spec('new')]);
            TestBed.tick();
            await service.waitUntilReady();

            expect([...service.datasets().keys()]).toEqual(['kept', 'changed', 'new']);
            expect(service.getDatasetConfig('kept')).toBe(kept);
            expect(keptEnded).not.toHaveBeenCalled();
            expect(changedEnded).toHaveBeenCalled();
            expect(service.getDatasetConfig('changed')?.period).toBe(30);
            expect(service.getDataSourceInfo('gone')).toBeUndefined();
            expect(service.getDatasetBatchThenLiveObservable('gone')).toBeNull();
            service.ngOnDestroy();
        }));

        it('records a path that already holds a value, and releases it once when it stops', inject([DatasetStreamService], async (service: DatasetStreamService) => {
            (dataServiceMock as { getPathUnitType: unknown }).getPathUnitType = vi.fn().mockReturnValueOnce(undefined).mockReturnValue('number');
            wanted.set([spec('now', { sampleTime: 500, timeScaleFormat: 'Last Minute' })]);
            await service.waitUntilReady();
            expect(await pointsOf(service, 'now')).toHaveLength(1);

            wanted.set([]);
            TestBed.tick();

            // Once for the wait for its unit, once for its recording: none left behind.
            expect(dataServiceMock.unsubscribePath).toHaveBeenCalledTimes(2);
            expect(service.getDataSourceInfo('now')).toBeUndefined();
        }));

        it('waits for the path\'s unit, which comes with its first value, before seeding its history as angles', inject([DatasetStreamService], async (service: DatasetStreamService) => {
            const path$ = new BehaviorSubject<IPathUpdate>({ data: { value: null, timestamp: null }, state: 'normal', staleness: FRESH_STALENESS, meta: null } as unknown as IPathUpdate);
            dataServiceMock.subscribePath.mockReturnValue(path$.asObservable());
            const units = vi.fn().mockReturnValueOnce(undefined).mockReturnValue('rad');
            (dataServiceMock as { getPathUnitType: unknown }).getPathUnitType = units;
            wanted.set([spec('heading', { path: 'navigation.headingTrue', timeScaleFormat: 'hour', period: 1 })]);
            await service.waitUntilReady();

            // Startup does not wait: the dataset is there, its history is not asked for yet.
            expect(service.getDatasetConfig('heading')?.baseUnit).toBe('');
            expect(historyServiceMock.getValues).not.toHaveBeenCalled();

            path$.next({ data: { value: 1, timestamp: null }, state: 'normal', staleness: FRESH_STALENESS, meta: null });
            await vi.waitFor(() => expect(historyServiceMock.getValues).toHaveBeenCalled());
            expect(units).toHaveBeenCalledTimes(2);
            expect(dataServiceMock.unsubscribePath).toHaveBeenCalledWith('navigation.headingTrue', 'default');
            service.ngOnDestroy();
        }));
    });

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
        await start(service, config);
        const sampleTime = service.getDataSourceInfo(config.uuid)!.sampleTime;
        const values = async () => (await pointsOf(service, config.uuid)).map(point => point.data.value);
        const tick = () => vi.advanceTimersByTimeAsync(sampleTime);

        await tick();
        const beforeStale = (await values()).length;

        path$.next({ data: { value: null, timestamp: null }, state: 'normal', staleness: { stale: true, since: new Date(), lastValue: null }, meta: null });
        await tick();
        await tick();
        expect((await values()).length).toBe(beforeStale);

        path$.next(fresh(6));
        await tick();
        expect((await values()).at(-1)).toBe(6);

        // A sensor null (no reading) is a gap too, not a repeat of the last value.
        const beforeNull = (await values()).length;
        path$.next({ data: { value: null, timestamp: null }, state: 'normal', staleness: FRESH_STALENESS, meta: null });
        await tick();
        await tick();
        expect((await values()).length).toBe(beforeNull);

        path$.next(fresh(7));
        await tick();
        expect((await values()).at(-1)).toBe(7);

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
        await start(service, config);
        const sampleTime = service.getDataSourceInfo(config.uuid)!.sampleTime;
        const values = async () => (await pointsOf(service, config.uuid)).map(point => point.data.value);
        const tick = () => vi.advanceTimersByTimeAsync(sampleTime);
        await tick();
        const beforeLoss = (await values()).length;

        dataStreamLost.set({ lost: true, since: new Date() });
        await tick();
        await tick();
        expect((await values()).length).toBe(beforeLoss);

        dataStreamLost.set({ lost: false, since: null });
        await tick();
        expect((await values()).length).toBe(beforeLoss + 1);

        service.ngOnDestroy();
        vi.useRealTimers();
    }));
});
