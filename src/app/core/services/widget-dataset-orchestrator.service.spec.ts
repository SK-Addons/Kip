import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WidgetDatasetOrchestratorService } from './widget-dataset-orchestrator.service';
import { DatasetStreamService, IDatasetServiceDatasetConfig } from './dataset-stream.service';
import { IWidgetSvcConfig } from '../interfaces/widgets-interface';
import { SettingsService } from './settings.service';
import { IAppConfig } from '../interfaces/app-settings.interfaces';
import { Dashboard } from './dashboard.service';
import { signal } from '@angular/core';
import { ConfigService, TConfigStatus } from '../config/config.service';

describe('WidgetDatasetOrchestratorService', () => {
    let service: WidgetDatasetOrchestratorService;
    let datasetSpy: {
        getDatasetConfig: ReturnType<typeof vi.fn>;
        create: ReturnType<typeof vi.fn>;
        edit: ReturnType<typeof vi.fn>;
        removeIfExists: ReturnType<typeof vi.fn>;
        list: ReturnType<typeof vi.fn>;
    };
    let settingsMock: {
        getAppConfig: () => IAppConfig;
        getDashboardConfig: () => Dashboard[];
    };
    let configVersion: number;
    let configStatus: ReturnType<typeof signal<TConfigStatus>>;
    let dashboards: Dashboard[];

    beforeEach(() => {
        datasetSpy = {
            getDatasetConfig: vi.fn().mockName("DatasetStreamService.getDatasetConfig"),
            create: vi.fn().mockName("DatasetStreamService.create"),
            edit: vi.fn().mockName("DatasetStreamService.edit"),
            removeIfExists: vi.fn().mockName("DatasetStreamService.removeIfExists"),
            list: vi.fn().mockName("DatasetStreamService.list")
        };

        configVersion = 12;
        configStatus = signal<TConfigStatus>('ready');
        dashboards = [];
        settingsMock = {
            getAppConfig: () => ({ configVersion } as IAppConfig),
            getDashboardConfig: () => dashboards
        };

        TestBed.configureTestingModule({
            providers: [
                WidgetDatasetOrchestratorService,
                { provide: DatasetStreamService, useValue: datasetSpy },
                { provide: SettingsService, useValue: settingsMock },
                { provide: ConfigService, useValue: { status: configStatus } }
            ]
        });

        service = TestBed.inject(WidgetDatasetOrchestratorService);
    });

    it('creates Data Chart dataset when missing', () => {
        datasetSpy.getDatasetConfig.mockReturnValue(undefined);

        const cfg = {
            datachartPath: ' navigation.speedThroughWater ',
            datachartSource: '',
            timeScale: 'minute',
            period: 10
        } as unknown as IWidgetSvcConfig;

        service.syncDataChartDataset('widget-1', cfg, 'sig-1');

        expect(datasetSpy.create).toHaveBeenCalledWith('navigation.speedThroughWater', 'default', 'minute', 10, 'sig-1', true, false, 'widget-1', undefined);
    });

    it('edits existing Data Chart dataset when config changes', () => {
        const existing: IDatasetServiceDatasetConfig = {
            uuid: 'widget-1',
            path: 'navigation.speedOverGround',
            pathSource: 'default',
            baseUnit: 'number',
            timeScaleFormat: 'minute',
            period: 5,
            label: 'old-label',
            editable: false
        };

        datasetSpy.getDatasetConfig.mockReturnValue(existing);

        const cfg = {
            datachartPath: 'navigation.speedThroughWater',
            datachartSource: 'src-1',
            timeScale: 'minute',
            period: 10
        } as unknown as IWidgetSvcConfig;

        service.syncDataChartDataset('widget-1', cfg, 'sig-1');

        expect(datasetSpy.edit).toHaveBeenCalledWith({
            ...existing,
            path: 'navigation.speedThroughWater',
            pathSource: 'src-1',
            timeScaleFormat: 'minute',
            period: 10,
            label: 'sig-1',
            editable: false
        }, true);
    });

    it('records the Numeric mini-chart every 500 ms, in a persisted dataset that runs from startup', () => {
        datasetSpy.getDatasetConfig.mockReturnValue(undefined);

        service.syncNumericMiniChartDataset('widget-2', 'navigation.speedOverGround', 'default');

        expect(datasetSpy.create).toHaveBeenCalledWith('navigation.speedOverGround', 'default', 'minute', 0.2, 'simple-chart-widget-2', true, false, 'widget-2', 500);
    });

    it('does not create Numeric mini-chart dataset when path is empty', () => {
        service.syncNumericMiniChartDataset('widget-2', '   ', 'default');

        expect(datasetSpy.create).not.toHaveBeenCalled();
        expect(datasetSpy.edit).not.toHaveBeenCalled();
    });

    it('creates both Windtrends datasets when missing', () => {
        datasetSpy.getDatasetConfig.mockReturnValue(undefined);

        service.syncWindTrendsDatasets('widget-wind-1', 'Last 30 Minutes');

        expect(datasetSpy.create).toHaveBeenCalledWith('self.environment.wind.directionTrue', 'default', 'Last 30 Minutes', 30, 'windtrends-widget-wind-1', true, false, 'widget-wind-1-twd', undefined);

        expect(datasetSpy.create).toHaveBeenCalledWith('self.environment.wind.speedTrue', 'default', 'Last 30 Minutes', 30, 'speedtrends-widget-wind-1', true, false, 'widget-wind-1-tws', undefined);
    });

    it('removes owned datasets by exact uuid and prefix', () => {
        datasetSpy.list.mockReturnValue([
            { uuid: 'widget-abc' } as IDatasetServiceDatasetConfig,
            { uuid: 'widget-abc-twd' } as IDatasetServiceDatasetConfig,
            { uuid: 'widget-other' } as IDatasetServiceDatasetConfig
        ]);

        service.removeOwnedDatasets('widget-abc', true);

        expect(datasetSpy.removeIfExists.mock.calls).toEqual([
            ['widget-abc', false],
            ['widget-abc-twd', true]
        ]);
    });

    it('forwards removeDatasetIfExists to DatasetStreamService', () => {
        service.removeDatasetIfExists('widget-9', false);

        expect(datasetSpy.removeIfExists).toHaveBeenCalledWith('widget-9', false);
    });

    it('removes datasets owned by a group and its nested children', () => {
        datasetSpy.list.mockReturnValue([
            { uuid: 'group-1' } as IDatasetServiceDatasetConfig,
            { uuid: 'child-chart' } as IDatasetServiceDatasetConfig,
            { uuid: 'child-wind-twd' } as IDatasetServiceDatasetConfig,
            { uuid: 'child-wind-tws' } as IDatasetServiceDatasetConfig,
            { uuid: 'other-widget' } as IDatasetServiceDatasetConfig
        ]);

        service.removeOwnedDatasetsForNodes([
            { id: 'group-1', subGridOpts: { children: [{ id: 'child-chart' }, { id: 'child-wind' }] } }
        ]);

        expect(datasetSpy.removeIfExists.mock.calls).toEqual([
            ['group-1', false],
            ['child-chart', false],
            ['child-wind-twd', false],
            ['child-wind-tws', true]
        ]);
    });

    it('keeps datasets whose owner is still in use elsewhere', () => {
        datasetSpy.list.mockReturnValue([
            { uuid: 'child-chart' } as IDatasetServiceDatasetConfig,
            { uuid: 'child-wind-twd' } as IDatasetServiceDatasetConfig
        ]);

        service.removeOwnedDatasetsForNodes(
            [{ id: 'group-1', subGridOpts: { children: [{ id: 'child-chart' }, { id: 'child-wind' }] } }],
            [{ id: 'group-copy', subGridOpts: { children: [{ id: 'child-chart' }] } }]
        );

        expect(datasetSpy.removeIfExists.mock.calls).toEqual([['child-wind-twd', true]]);
    });

    describe('pruneOrphanDatasets', () => {
        beforeEach(() => {
            dashboards = [
                {
                    id: 'd-1',
                    name: 'Main',
                    configuration: [
                        { id: 'top-chart' },
                        { id: 'group-1', subGridOpts: { children: [{ id: 'child-chart' }, { id: 'child-wind' }] } }
                    ]
                } as Dashboard
            ];
            datasetSpy.list.mockReturnValue([
                { uuid: 'top-chart', label: 'navigation.speedOverGround|m/s|default|minute|10' } as IDatasetServiceDatasetConfig,
                { uuid: 'child-chart', label: 'simple-chart-child-chart' } as IDatasetServiceDatasetConfig,
                { uuid: 'child-wind-twd', label: 'windtrends-child-wind' } as IDatasetServiceDatasetConfig,
                { uuid: 'child-wind-tws', label: 'speedtrends-child-wind' } as IDatasetServiceDatasetConfig,
                { uuid: 'deleted-widget', label: 'navigation.headingTrue|rad|default|minute|10' } as IDatasetServiceDatasetConfig,
                { uuid: 'deleted-wind-twd', label: 'windtrends-deleted-wind' } as IDatasetServiceDatasetConfig
            ]);
            vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        });

        it('keeps datasets of top-level and group-nested widgets and removes orphans, persisting once', () => {
            service.pruneOrphanDatasets();

            expect(datasetSpy.removeIfExists.mock.calls).toEqual([
                ['deleted-widget', false],
                ['deleted-wind-twd', true]
            ]);
        });

        it('does nothing while a configuration upgrade is pending', () => {
            configStatus.set('upgrade-required');

            service.pruneOrphanDatasets();

            expect(datasetSpy.removeIfExists).not.toHaveBeenCalled();
        });

        it('does nothing for configurations older than version 12', () => {
            configVersion = 11;

            service.pruneOrphanDatasets();

            expect(datasetSpy.removeIfExists).not.toHaveBeenCalled();
        });
    });
});
