import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfigurationUpgradeService, LOCAL_V12_BACKUP_KEY } from './configuration-upgrade.service';
import { StorageService } from '../services/storage.service';
import { signal } from '@angular/core';
import { ConfigService } from '../config/config.service';
import type { IConfig } from '../interfaces/app-settings.interfaces';

describe('ConfigurationUpgradeService', () => {
    let service: ConfigurationUpgradeService;

    const mockStorage = {
        listConfigs: vi.fn().mockResolvedValue([]),
        getConfig: vi.fn().mockResolvedValue(null),
        setConfig: vi.fn().mockResolvedValue(undefined)
    };

    const storage = signal<'server' | 'browser'>('server');
    const mockConfig = {
        access: () => ({ storage: storage() }),
        document: signal<IConfig | null>(null),
        loadReplaced: vi.fn().mockResolvedValue({ kind: 'loaded' }),
        resetConfiguration: vi.fn().mockResolvedValue(true)
    };

    beforeEach(() => {
        mockStorage.listConfigs.mockClear();
        mockStorage.getConfig.mockClear();
        mockStorage.setConfig.mockReset().mockResolvedValue(undefined);
        storage.set('server');
        mockConfig.document.set(null);
        mockConfig.loadReplaced.mockClear();
        mockConfig.resetConfiguration.mockClear();

        TestBed.configureTestingModule({
            providers: [
                ConfigurationUpgradeService,
                { provide: StorageService, useValue: mockStorage },
                { provide: ConfigService, useValue: mockConfig }
            ]
        });
        service = TestBed.inject(ConfigurationUpgradeService);
    });

    it('should be created', () => {
        expect(service).toBeTruthy();
    });

    it('should support calling runUpgrade without a version argument', async () => {
        await service.runUpgrade();

        expect(mockStorage.listConfigs).toHaveBeenCalledWith(9);
        expect(service.error()).toBeNull();
    });

    it('startFresh retires BOTH global and user legacy configs via an awaited write before resetting', async () => {
        // No configuration loaded (ConfigService still waits): a first start on the server.
        mockStorage.listConfigs.mockResolvedValueOnce([
            { scope: 'global', name: 'gconf' },
            { scope: 'user', name: 'uconf' }
        ]);
        mockStorage.getConfig.mockImplementation(async () => ({ app: { configVersion: 10 } }));

        service.startFresh();

        // The reset (which reloads the page) must run only after retiring completes.
        await vi.waitFor(() => expect(mockConfig.resetConfiguration).toHaveBeenCalled());

        // Global must be retired via an awaited setConfig (not a deferred fire-and-forget),
        // to legacy file version 9 with configVersion 0 — same as the user scope.
        expect(mockStorage.setConfig).toHaveBeenCalledWith(
            'global', 'gconf', expect.objectContaining({ app: expect.objectContaining({ configVersion: 0 }) }), 9);
        expect(mockStorage.setConfig).toHaveBeenCalledWith(
            'user', 'uconf', expect.objectContaining({ app: expect.objectContaining({ configVersion: 0 }) }), 9);
    });

    const v12Widget = (id: string, selector = 'widget-host2') => ({
        id, x: 1, y: 2, w: 3, h: 4, selector,
        input: { widgetProperties: { uuid: id, type: 'widget-numeric', config: { displayName: id } } }
    });
    const v13Widget = (id: string, component = 'widget-host2') => ({
        id, x: 1, y: 2, w: 3, h: 4, component,
        props: { widgetProperties: { uuid: id, type: 'widget-numeric', config: { displayName: id } } }
    });
    const v12Config = () => ({
        app: { configVersion: 12, instanceName: 'Helm' },
        theme: { themeName: '' },
        dashboards: [{
            id: 'd-0',
            name: 'Main',
            configuration: [
                v12Widget('w-1'),
                { ...v12Widget('g-1', 'group-widget'), subGridOpts: { column: 4, children: [v12Widget('child-1')] } }
            ]
        }]
    });
    const v13Config = () => ({
        app: { configVersion: 13, instanceName: 'Helm' },
        theme: { themeName: '' },
        dashboards: [{
            id: 'd-0',
            name: 'Main',
            configuration: [
                v13Widget('w-1'),
                { ...v13Widget('g-1', 'group-widget'), subGridOpts: { column: 4, children: [v13Widget('child-1')] } }
            ]
        }]
    });

    describe('shared configurations', () => {
        /** Server files: file version -> 'scope/name' -> configuration. */
        const serverHas = (files: Record<number, Record<string, unknown>>) => {
            mockStorage.listConfigs.mockImplementation(async (file: number) => Object.keys(files[file] ?? {}).map(key => {
                const [scope, name] = key.split('/');
                return { scope, name };
            }));
            mockStorage.getConfig.mockImplementation(async (scope: string, name: string, file: number) => structuredClone(files[file][`${scope}/${name}`]));
        };

        beforeEach(() => vi.useFakeTimers());
        afterEach(() => {
            vi.useRealTimers();
            mockStorage.listConfigs.mockReset().mockResolvedValue([]);
        });

        it('converts the previous file into the current one, group children included, and leaves it as it is', async () => {
            serverHas({ 11: { 'user/default': v12Config(), 'global/shared': v12Config() } });

            await service.runUpgrade(12);
            vi.advanceTimersByTime(2000);

            expect(mockStorage.setConfig.mock.calls).toEqual([
                ['user', 'default', v13Config(), 13],
                ['global', 'shared', v13Config(), 13]
            ]);
            expect(mockConfig.loadReplaced).toHaveBeenCalledTimes(1);
        });

        it('keeps a global configuration that another user already upgraded', async () => {
            serverHas({
                11: { 'global/shared': v12Config(), 'user/default': v12Config() },
                13: { 'global/shared': v13Config() }
            });

            await service.runUpgrade(12);

            expect(mockStorage.setConfig.mock.calls).toEqual([['user', 'default', v13Config(), 13]]);
        });

        it('only reloads when another display has just upgraded the active configuration', async () => {
            serverHas({ 11: { 'user/default': v12Config() }, 13: { 'user/default': v13Config() } });

            await service.runUpgrade(12);
            vi.advanceTimersByTime(2000);

            expect(mockStorage.setConfig).not.toHaveBeenCalled();
            expect(service.error()).toBeNull();
            expect(mockConfig.loadReplaced).toHaveBeenCalledTimes(1);
        });

        it('converts an imported older configuration in place, without reading the previous file again', async () => {
            serverHas({
                11: { 'user/default': v12Config(), 'user/deleted-since': v12Config() },
                13: { 'user/default': v12Config(), 'user/current': v13Config() }
            });

            await service.runUpgrade(12);

            expect(mockStorage.setConfig.mock.calls).toEqual([['user', 'default', v13Config(), 13]]);
            expect(mockStorage.listConfigs).not.toHaveBeenCalledWith(11);
        });

        it('skips configurations that are too old', async () => {
            serverHas({ 11: { 'user/old': { app: { configVersion: 5 } }, 'user/default': v12Config() } });

            await service.runUpgrade(12);

            expect(mockStorage.setConfig.mock.calls.map(call => call[1])).toEqual(['default']);
            expect(service.error()).toBeNull();
        });

        it('reduces a KIP 4.8 device selection to one id per device, in groups too', async () => {
            const config = v12Config();
            const charger = (widget: ReturnType<typeof v12Widget>) => {
                widget.input.widgetProperties.config = {
                    displayName: 'Chargers',
                    charger: {
                        trackedDevices: [
                            { id: 'mppt1' },
                            { id: 'mppt1' }
                        ],
                        groups: [{ id: 'g', name: 'All', memberIds: ['mppt1||Renogy Rover', 'mppt1||default'], connectionMode: 'parallel' }]
                    }
                } as never;
                return widget;
            };
            const child = charger(v12Widget('child-1'));
            config.dashboards[0].configuration = [charger(v12Widget('w-1')), { ...v12Widget('g-1', 'group-widget'), subGridOpts: { column: 4, children: [child] } }];
            serverHas({ 11: { 'user/default': config } });

            await service.runUpgrade(12);

            const [w1, group] = mockStorage.setConfig.mock.calls[0][2].dashboards[0].configuration;
            const expected = {
                trackedDevices: [{ id: 'mppt1' }],
                groups: [{ id: 'g', name: 'All', memberIds: ['mppt1'], connectionMode: 'parallel' }]
            };
            expect(w1.props.widgetProperties.config.charger).toEqual(expected);
            expect(group.subGridOpts.children[0].props.widgetProperties.config.charger).toEqual(expected);
        });

        it('takes a version 11 configuration to the current version', async () => {
            const config = v12Config();
            config.app.configVersion = 11;
            config.dashboards[0].configuration = [v12Widget('w-1', 'widget-numeric')];
            serverHas({ 11: { 'user/default': config } });

            await service.runUpgrade(11);

            expect(mockStorage.setConfig).toHaveBeenCalledExactlyOnceWith('user', 'default', expect.objectContaining({
                app: expect.objectContaining({ configVersion: 13 }),
                // The 11 -> 12 step doubles the grid.
                dashboards: [expect.objectContaining({ configuration: [{ ...v13Widget('w-1'), x: 2, y: 4, w: 6, h: 8 }] })]
            }), 13);
        });

        it('does not reload in a loop when the server refuses the upgraded configuration', async () => {
            serverHas({ 11: { 'user/default': v12Config() } });
            mockStorage.setConfig.mockRejectedValue(new Error('denied'));

            await service.runUpgrade(12);
            vi.advanceTimersByTime(2000);

            expect(service.error()).toContain('was not upgraded');
            expect(service.upgrading()).toBe(true);
            expect(mockConfig.loadReplaced).not.toHaveBeenCalled();
        });

        it('takes a version 10 configuration to the current version', async () => {
            serverHas({ 9: {
                'user/default': {
                    app: { configVersion: 10, dataSets: [] },
                    theme: { themeName: '' },
                    widget: { widgets: [{ uuid: 'w-1', type: 'WidgetNumeric', config: { displayName: 'SOG' } }] },
                    layout: { rootSplits: ['s-1'], splitSets: [{ uuid: 's-1', splitAreas: [{ type: 'widget', uuid: 'w-1' }] }] }
                }
            } });

            await service.runUpgrade();

            const upgraded = mockStorage.setConfig.mock.calls[0][2];
            expect(upgraded.app.configVersion).toBe(13);
            expect(upgraded.dashboards[0].configuration).toEqual([{
                id: 'w-1', x: 0, y: 0, w: 3, h: 3,
                component: 'widget-host2',
                props: { widgetProperties: { type: 'widget-numeric', uuid: 'w-1', config: { displayName: 'SOG' } } }
            }]);
        });
    });

    describe('local configuration', () => {
        const saved = (key: string) => JSON.parse(localStorage.getItem(key) ?? 'null');

        beforeEach(() => {
            vi.useFakeTimers();
            storage.set('browser');
            const config = v12Config();
            localStorage.setItem('appConfig', JSON.stringify(config.app));
            localStorage.setItem('dashboardsConfig', JSON.stringify(config.dashboards));
            localStorage.setItem('themeConfig', JSON.stringify(config.theme));
        });
        afterEach(() => {
            vi.useRealTimers();
            localStorage.clear();
        });

        it('keeps a copy, converts version 12 and starts with it without reloading', async () => {
            service.upgrading.set(true);
            await service.runUpgrade(12);
            await vi.advanceTimersByTimeAsync(0);

            expect(saved('appConfig')).toEqual(v13Config().app);
            expect(saved('dashboardsConfig')).toEqual(v13Config().dashboards);
            expect(saved(LOCAL_V12_BACKUP_KEY)).toEqual(v12Config());
            expect(mockConfig.loadReplaced).toHaveBeenCalledTimes(1);
            expect(service.upgrading()).toBe(false);
        });

        it('says so, and stays, when the upgraded configuration cannot be read', async () => {
            mockConfig.loadReplaced.mockResolvedValueOnce({ kind: 'error', status: 0 });
            service.upgrading.set(true);

            await service.runUpgrade(12);
            await vi.advanceTimersByTimeAsync(0);

            expect(service.error()).toContain('could not be read');
            expect(service.upgrading()).toBe(true);
        });

        it('does not replace the copy when it runs again', async () => {
            await service.runUpgrade(12);
            localStorage.setItem('appConfig', JSON.stringify({ configVersion: 12, instanceName: 'Imported' }));

            await service.runUpgrade(12);

            expect(saved('appConfig')).toEqual({ configVersion: 13, instanceName: 'Imported' });
            expect(saved(LOCAL_V12_BACKUP_KEY)).toEqual(v12Config());
        });
    });
});
