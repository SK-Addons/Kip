import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfigurationUpgradeService, LOCAL_V12_BACKUP_KEY } from './configuration-upgrade.service';
import { StorageService } from '../storage.service';
import { signal } from '@angular/core';
import { ConfigService } from '../config.service';
import { LocalConfigService } from '../local-config.service';
import type { IConfig } from '../../interfaces/app-settings.interfaces';

describe('ConfigurationUpgradeService', () => {
    let service: ConfigurationUpgradeService;

    const mockStorage = {
        listConfigs: vi.fn().mockResolvedValue([]),
        getConfig: vi.fn().mockResolvedValue(null),
        setConfig: vi.fn().mockResolvedValue(undefined)
    };

    const storage = signal<'server' | 'browser'>('server');
    const canWriteGlobal = signal(true);
    const mockConfig = {
        access: () => ({ storage: storage(), canWriteGlobal: canWriteGlobal() }),
        document: signal<IConfig | null>(null),
        loadReplaced: vi.fn().mockResolvedValue({ kind: 'loaded' }),
        replaceDocument: vi.fn().mockResolvedValue(true)
    };
    // This device's own settings (D20): the upgrade gives it the name the user's configuration held.
    const deviceName = signal('');
    const localConfig = {
        deviceName,
        setDevice: vi.fn((changes: { deviceName?: string }) => { if (changes.deviceName !== undefined) deviceName.set(changes.deviceName); })
    };

    beforeEach(() => {
        mockStorage.listConfigs.mockClear();
        mockStorage.getConfig.mockClear();
        mockStorage.setConfig.mockReset().mockResolvedValue(undefined);
        storage.set('server');
        canWriteGlobal.set(true);
        mockConfig.replaceDocument.mockReset().mockResolvedValue(true);
        mockConfig.document.set(null);
        mockConfig.loadReplaced.mockClear();
        deviceName.set('');
        localConfig.setDevice.mockClear();

        TestBed.configureTestingModule({
            providers: [
                ConfigurationUpgradeService,
                { provide: StorageService, useValue: mockStorage },
                { provide: ConfigService, useValue: mockConfig },
                { provide: LocalConfigService, useValue: localConfig }
            ]
        });
        service = TestBed.inject(ConfigurationUpgradeService);
    });

    it('should be created', () => {
        expect(service).toBeTruthy();
    });

    const v12Widget = (id: string, selector = 'widget-host2') => ({
        id, x: 1, y: 2, w: 3, h: 4, selector,
        input: { widgetProperties: { uuid: id, type: 'widget-numeric', config: { displayName: id } } }
    });
    const v13Widget = (id: string, component = 'widget-host2') => ({
        id, x: 1, y: 2, w: 3, h: 4, component,
        props: { widgetProperties: { uuid: id, type: 'widget-numeric', config: { title: id } } }
    });
    const v12Config = () => ({
        app: { configVersion: 12, instanceName: 'Helm', isRemoteControl: true },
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
        app: { configVersion: 13 },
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

        it('leaves the global configurations to an administrator', async () => {
            canWriteGlobal.set(false);
            serverHas({ 11: { 'user/default': v12Config(), 'global/shared': v12Config() } });

            await service.runUpgrade(12);

            expect(mockStorage.setConfig.mock.calls).toEqual([['user', 'default', v13Config(), 13]]);
            expect(service.error()).toBeNull();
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
    });

    describe('local configuration', () => {
        const copy = () => JSON.parse(localStorage.getItem(LOCAL_V12_BACKUP_KEY) ?? 'null');

        beforeEach(() => {
            storage.set('browser');
            mockConfig.document.set(v12Config() as unknown as IConfig);
        });
        afterEach(() => localStorage.clear());

        it('keeps a copy, converts version 12 and starts with it without reloading', async () => {
            await service.runUpgrade(12);

            expect(mockConfig.replaceDocument).toHaveBeenCalledExactlyOnceWith(v13Config(), true);
            expect(copy()).toEqual(v12Config());
            expect(service.upgrading()).toBe(false);
        });

        it('converts version 11', async () => {
            const config = v12Config();
            config.app.configVersion = 11;
            config.dashboards[0].configuration = [v12Widget('w-1', 'widget-numeric')];
            mockConfig.document.set(config as unknown as IConfig);

            await service.runUpgrade(11);

            const [upgraded] = mockConfig.replaceDocument.mock.calls[0];
            expect(upgraded.app.configVersion).toBe(13);
            expect(upgraded.dashboards[0].configuration).toEqual([{ ...v13Widget('w-1'), x: 2, y: 4, w: 6, h: 8 }]);
            expect(service.upgrading()).toBe(false);
        });

        it('says so, and stays, when the upgraded configuration cannot be saved', async () => {
            mockConfig.replaceDocument.mockResolvedValue(false);

            await service.runUpgrade(12);

            expect(service.error()).toContain('could not be saved');
            expect(service.upgrading()).toBe(true);
        });

        it('does not replace the copy when it runs again', async () => {
            await service.runUpgrade(12);
            mockConfig.document.set({ ...v12Config(), app: { configVersion: 12, instanceName: 'Imported' } } as unknown as IConfig);

            await service.runUpgrade(12);

            expect(mockConfig.replaceDocument).toHaveBeenCalledTimes(2);
            expect(copy()).toEqual(v12Config());
        });

        it('D20 gives this device the name and the Remote Control that KIP 4 kept for its user', async () => {
            await service.runUpgrade(12);

            expect(localConfig.setDevice).toHaveBeenCalledExactlyOnceWith({ deviceName: 'Helm', remoteControl: true });
            expect(mockConfig.replaceDocument.mock.lastCall?.[0].app).not.toHaveProperty('instanceName');
        });

        it('D20 keeps the name this device already has', async () => {
            deviceName.set('Mast');

            await service.runUpgrade(12);

            expect(localConfig.setDevice).not.toHaveBeenCalled();
        });
    });
});
