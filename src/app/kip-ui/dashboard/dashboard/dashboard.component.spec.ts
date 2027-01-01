import type { Mock } from "vitest";
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Subject, of } from 'rxjs';
import { signal, WritableSignal } from '@angular/core';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { NgGridStackWidget } from 'gridstack/dist/angular';

import { InputInUseService } from '../../../core/input/input-in-use.service';
import { DashboardComponent } from './dashboard.component';
import { Dashboard, DashboardService } from '../../../core/dashboard/dashboard.service';
import { ToastService } from '../../../core/ui/toast.service';
import { PluginConfigClientService } from '../../../core/plugin/plugin-config-client.service';
import { DialogService, type IWidgetChoice } from '../../../core/ui/dialog.service';
import { DragStateService } from '../../../core/dashboard/drag-state.service';
import { WidgetService } from '../../../core/widget/widget.service';
import type { WidgetConfig } from '../../../core/widget/widget-config';
import type { GesturePoint } from '../../../core/input/gesture.directive';
import { EditKeysDirective } from './edit-keys.directive';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { DashboardClipboardBottomSheetComponent } from '../dashboard-clipboard-bottom-sheet/dashboard-clipboard-bottom-sheet.component';

interface DashboardComponentPrivateApi {
    saveDashboard: () => void;
    loadDashboard: (dashboardId: number) => void;
    deleteWidget: (item: unknown) => void;
    cancelLayoutChanges: () => void;
    _gridstack: () => {
        grid: {
            save: (saveContent: boolean, saveGridOpt: boolean) => unknown;
        };
    };
}

describe('DashboardComponent', () => {
    let fixture: ComponentFixture<DashboardComponent>;
    let component: DashboardComponent;
    let privateApi: DashboardComponentPrivateApi;
    let mockDashboardService: Omit<DashboardService, 'dashboards'> & { dashboards: WritableSignal<Dashboard[]> };
    let gridMock: {
        grid: {
            save: Mock;
            load: Mock;
            batchUpdate: Mock;
            addWidget: Mock;
            willItFit: Mock;
            isAreaEmpty: Mock;
            getGridItems: Mock;
            setStatic: Mock;
            setAnimation: Mock;
            removeWidget: Mock;
            getCellFromPixel: Mock;
            getColumn: Mock;
            getCellHeight: Mock;
            opts: { maxRow: number };
            engine: { nodes: unknown[] };
        };
    };
    /** A widget chosen in the Add Widget dialog: the user adds it with `saved`, or with its config as shown; null goes back. */
    const choiceOf = (widget: object, saved?: WidgetConfig | null) => ({
        widget,
        whileLoading: vi.fn(<T>(work: Promise<T>) => work),
        options: vi.fn(async (config: WidgetConfig) => (saved === undefined ? config : saved ?? undefined)),
        close: vi.fn()
    });
    const addChosen = (choice: ReturnType<typeof choiceOf>) => (component as unknown as {
        addChosenWidget: (grid: unknown, choice: unknown, x: number, y: number) => Promise<void>;
    }).addChosenWidget(gridMock.grid, choice, 1, 1);

    beforeEach(async () => {
        mockDashboardService = {
            saveLayout: vi.fn().mockName("DashboardService.saveLayout"),
            setEditMode: vi.fn().mockName("DashboardService.setEditMode"),
            notifyLayoutEditSaved: vi.fn().mockName("DashboardService.notifyLayoutEditSaved"),
            notifyLayoutEditCanceled: vi.fn().mockName("DashboardService.notifyLayoutEditCanceled"),
            navigateToNextDashboard: vi.fn().mockName("DashboardService.navigateToNextDashboard"),
            navigateToPreviousDashboard: vi.fn().mockName("DashboardService.navigateToPreviousDashboard"),
            setWidgetClipboardFromNode: vi.fn().mockName("DashboardService.setWidgetClipboardFromNode"),
            clearWidgetClipboard: vi.fn().mockName("DashboardService.clearWidgetClipboard"),
            createWidgetCopy: (source: NgGridStackWidget) => DashboardService.prototype.createWidgetCopy(source),
            isEditMode: signal(false),
            activeDashboard: signal(0),
            lastCycle: signal(null),
            dashboards: signal([{ id: 'd-0', configuration: [] }]),
            widgetClipboard: signal(null),
            draft: signal(null),
            draftChanged: signal(0),
            widgetAction$: new Subject(),
            editRequest$: new Subject()
        } as unknown as typeof mockDashboardService;

        const mockToastService = {
            error: vi.fn().mockName("ToastService.error")
        };
        const mockPluginConfigService = {
            getPluginStates: vi.fn().mockName("PluginConfigClientService.getPluginStates"),
            enablePlugins: vi.fn().mockName("PluginConfigClientService.enablePlugins")
        };
        const mockDialogService = {
            openAddWidgetDialog: vi.fn().mockName("DialogService.openAddWidgetDialog")
        };
        const mockWidgetService = {
            getComponentType: vi.fn().mockResolvedValue(class {}),
            getDefinition: vi.fn()
        };
        const mockDragState = {
            isDragging: signal(false)
        };

        await TestBed.configureTestingModule({
            imports: [DashboardComponent],
            providers: [
                provideRouter([]),
                { provide: DashboardService, useValue: mockDashboardService },
                { provide: ToastService, useValue: mockToastService },
                { provide: PluginConfigClientService, useValue: mockPluginConfigService },
                { provide: DialogService, useValue: mockDialogService },
                { provide: DragStateService, useValue: mockDragState },
                { provide: WidgetService, useValue: mockWidgetService },

            ]
        }).compileComponents();

        fixture = TestBed.createComponent(DashboardComponent);
        component = fixture.componentInstance;
        privateApi = component as unknown as DashboardComponentPrivateApi;
        vi.spyOn(component, 'ngOnDestroy').mockImplementation(() => undefined);

        gridMock = {
            grid: {
                save: vi.fn().mockReturnValue([]),
                load: vi.fn(),
                batchUpdate: vi.fn(),
                addWidget: vi.fn(() => Object.assign(document.createElement('div'), { getAnimations: () => [], gridstackNode: { subGrid: null, subGridOpts: {} } })),
                willItFit: vi.fn().mockReturnValue(true),
                isAreaEmpty: vi.fn().mockReturnValue(true),
                getGridItems: vi.fn().mockReturnValue([]),
                setStatic: vi.fn(),
                setAnimation: vi.fn(),
                removeWidget: vi.fn(),
                getCellFromPixel: vi.fn().mockReturnValue({ x: 1, y: 1 }),
                getColumn: vi.fn().mockReturnValue(24),
                getCellHeight: vi.fn().mockReturnValue(33),
                opts: { maxRow: 24 },
                engine: { nodes: [] }
            }
        };

        vi.spyOn(privateApi, '_gridstack').mockReturnValue(gridMock);
    });

    it('animates the grid in edit mode only', () => {
        component.ngAfterViewInit();
        expect(gridMock.grid.setAnimation).toHaveBeenLastCalledWith(false);

        (mockDashboardService.isEditMode as WritableSignal<boolean>).set(true);
        TestBed.tick();
        expect(gridMock.grid.setAnimation).toHaveBeenLastCalledWith(true);

        (mockDashboardService.isEditMode as WritableSignal<boolean>).set(false);
        TestBed.tick();
        expect(gridMock.grid.setAnimation).toHaveBeenLastCalledWith(false);
    });

    it('shows a tap on a button of the empty dashboard before its action takes it away, and a click acts at once', async () => {
        const leave = () => (component as unknown as { leaveEmptyDashboard(button: 'edit' | 'help'): Promise<void> }).leaveEmptyDashboard('edit');
        const isTouch = vi.spyOn(TestBed.inject(InputInUseService), 'isTouch').mockReturnValue(true);
        vi.useFakeTimers();
        try {
            const left = leave();
            expect(mockDashboardService.setEditMode).not.toHaveBeenCalled();
            await vi.runAllTimersAsync();
            await left;
            expect(mockDashboardService.setEditMode).toHaveBeenCalledExactlyOnceWith(true);
        } finally {
            vi.useRealTimers();
        }

        isTouch.mockReturnValue(false);
        void leave();
        expect(mockDashboardService.setEditMode).toHaveBeenCalledTimes(2);
    });

    it('should create', () => {
        expect(component).toBeTruthy();
    });

    it('keeps the dashboard indicator through an edit, so that it does not show the last swipe again', () => {
        const indicator = () => fixture.nativeElement.querySelector('dashboard-scroller');
        fixture.detectChanges();
        const before = indicator();
        expect(before).not.toBeNull();

        mockDashboardService.isEditMode.set(true);
        fixture.detectChanges();
        mockDashboardService.isEditMode.set(false);
        fixture.detectChanges();

        expect(indicator()).toBe(before);
    });

    it('saves the grid to the dashboard it shows, by id', () => {
        privateApi.loadDashboard(0);
        privateApi.saveDashboard();

        expect(privateApi._gridstack().grid.save).toHaveBeenCalledWith(false, false);
        expect(mockDashboardService.saveLayout).toHaveBeenCalledWith('d-0', []);
    });

    it('should clone dashboard configuration before loading gridstack', () => {
        const configuration = [{ id: 'widget-1', x: 0, y: 0, w: 2, h: 2 }];
        mockDashboardService.dashboards.set([{ id: 'd-0', configuration }]);

        privateApi.loadDashboard(0);

        const loadedConfiguration = vi.mocked(gridMock.grid.load).mock.lastCall?.[0];
        expect(loadedConfiguration).toEqual(configuration);
        expect(loadedConfiguration).not.toBe(configuration);
    });

    describe('on a change of dashboard', () => {
        const goTo = (index: number): void => {
            mockDashboardService.activeDashboard.set(index);
            TestBed.tick();
        };

        beforeEach(() => {
            vi.useFakeTimers();
            mockDashboardService.dashboards.set(['a', 'b', 'c'].map(id => ({ id, configuration: [{ id: `widget-${id}` }] })));
            TestBed.tick();
            expect(gridMock.grid.load).toHaveBeenLastCalledWith([{ id: 'widget-a' }]);
            gridMock.grid.load.mockClear();
        });

        afterEach(() => vi.useRealTimers());

        it('draws the position indicator before it loads the widgets', () => {
            goTo(1);
            expect(gridMock.grid.load).not.toHaveBeenCalled();
            vi.runAllTimers();
            expect(gridMock.grid.load).toHaveBeenCalledExactlyOnceWith([{ id: 'widget-b' }]);
        });

        it('loads only the last one when the changes follow each other at once', () => {
            goTo(1);
            goTo(2);
            vi.runAllTimers();
            expect(gridMock.grid.load).toHaveBeenCalledExactlyOnceWith([{ id: 'widget-c' }]);
        });

        it('edits the new dashboard when the edit starts before its widgets are loaded', () => {
            goTo(1);
            mockDashboardService.isEditMode.set(true);
            TestBed.tick();
            expect(gridMock.grid.load).toHaveBeenCalledExactlyOnceWith([{ id: 'widget-b' }]);
            expect(mockDashboardService.activeDashboard()).toBe(1);
            vi.runAllTimers();
            expect(gridMock.grid.load).toHaveBeenCalledTimes(1);
        });

        it('keeps the widgets it shows when the user is back before they are replaced', () => {
            goTo(1);
            goTo(0);
            vi.runAllTimers();
            expect(gridMock.grid.load).not.toHaveBeenCalled();
        });
    });

    it('should not load, nor retry, a dashboard that does not exist', () => {
        const retry = vi.spyOn(globalThis, 'queueMicrotask');
        const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

        privateApi.loadDashboard(5);

        expect(gridMock.grid.load).not.toHaveBeenCalled();
        expect(retry).not.toHaveBeenCalled();
        expect(error).toHaveBeenCalled();
        retry.mockRestore();
        error.mockRestore();
    });

    describe('the Add Widget dialog', () => {
        const choose = async (widget: object) => {
            const choice = choiceOf(widget);
            vi.mocked(TestBed.inject(DialogService).openAddWidgetDialog).mockImplementation(handle => void handle(choice as unknown as IWidgetChoice));
            (component as unknown as { openAddWidgetDialog: (grid: unknown, x: number, y: number) => void })
                .openAddWidgetDialog(gridMock.grid, 1, 1);
            await vi.waitFor(() => expect(choice.whileLoading).toHaveBeenCalled());
            return choice;
        };

        beforeEach(() => mockDashboardService.isEditMode.set(true));

        it('should show the options of the chosen widget in the same dialog, then add it', async () => {
            const choice = await choose({ name: 'Numeric', selector: 'widget-numeric', minWidth: 1, minHeight: 2, config: { DEFAULT_CONFIG: { title: 'Default' } } });

            await vi.waitFor(() => expect(gridMock.grid.addWidget).toHaveBeenCalledTimes(1));
            expect(choice.options).toHaveBeenCalledWith({ title: 'Default' }, 'New Numeric');
            expect(choice.close).not.toHaveBeenCalled();
        });

        it('should keep the list open, and say why, when there is no room for the chosen widget', async () => {
            gridMock.grid.isAreaEmpty.mockReturnValue(false);
            const choice = choiceOf({ name: 'Numeric', selector: 'widget-numeric', minWidth: 1, minHeight: 2, config: { DEFAULT_CONFIG: {} } });

            await addChosen(choice);

            expect(choice.options).not.toHaveBeenCalled();
            expect(choice.close).not.toHaveBeenCalled();
            expect(TestBed.inject(ToastService).error).toHaveBeenCalledTimes(1);
        });
    });

    describe('a widget whose plugin is not on', () => {
        const racer = { name: 'Racer', selector: 'widget-racer-line', requiredPlugins: ['signalk-racer'], minWidth: 1, minHeight: 2, defaultWidth: 4, defaultHeight: 6, config: { DEFAULT_CONFIG: { title: 'Default' } } };
        const tryAdd = (widget: object) => addChosen(choiceOf(widget));
        const plugins = () => vi.mocked(TestBed.inject(PluginConfigClientService));
        const toast = () => vi.mocked(TestBed.inject(ToastService));

        beforeEach(() => mockDashboardService.isEditMode.set(true));

        it('should be added once its plugin is on', async () => {
            plugins().getPluginStates.mockResolvedValue(new Map([['signalk-racer', true]]));

            await tryAdd(racer);

            expect(gridMock.grid.addWidget).toHaveBeenCalledTimes(1);
        });

        it.each([
            ['its plugin was turned off meanwhile', new Map([['signalk-racer', false]]), racer],
            ['none of its any-of plugins is on', new Map([['autopilot', false]]), { ...racer, requiredPlugins: [], anyOfPlugins: ['autopilot', 'pypilot'] }],
            ['the plugins cannot be read', null, { ...racer, requiredPlugins: [], anyOfPlugins: ['autopilot'] }]
        ])('should not be added when %s, and say so', async (_, states, widget) => {
            plugins().getPluginStates.mockResolvedValue(states);

            await tryAdd(widget);

            expect(toast().error).toHaveBeenCalledWith(expect.stringContaining('its plugins are off'));
            expect(plugins().enablePlugins).not.toHaveBeenCalled();
            expect(gridMock.grid.addWidget).not.toHaveBeenCalled();
        });
    });

    describe('adding a new widget', () => {
        const numeric = { name: 'Numeric', selector: 'widget-numeric', minWidth: 1, minHeight: 2, defaultWidth: 4, defaultHeight: 6, config: { DEFAULT_CONFIG: { title: 'Default' } } };
        const group = { name: 'Group Widget', selector: 'group-widget', minWidth: 1, minHeight: 2, defaultWidth: 3, defaultHeight: 4, config: { DEFAULT_CONFIG: { title: 'Group', color: 'contrast' } } };
        const add = (widget: typeof numeric, saved?: WidgetConfig | null) => {
            const choice = choiceOf(widget, saved);
            return addChosen(choice).then(() => choice);
        };

        beforeEach(() => mockDashboardService.isEditMode.set(true));

        it('should show its options on its defaults, then add it with the options the user adds it with', async () => {
            const choice = await add(numeric, { title: 'Speed' });

            expect(choice.options).toHaveBeenCalledWith({ title: 'Default' }, 'New Numeric');
            const added = gridMock.grid.addWidget.mock.lastCall?.[0];
            expect(added).toMatchObject({ component: 'widget-host2', props: { widgetProperties: { type: 'widget-numeric', config: { title: 'Speed' } } } });
            expect(added.props.widgetProperties.uuid).toBe(added.id);
        });

        it('should add nothing when the user goes back or closes the dialog', async () => {
            await add(numeric, null);

            expect(gridMock.grid.addWidget).not.toHaveBeenCalled();
        });

        it('should start its options from a copy of its defaults', async () => {
            const choice = await add(numeric);

            expect(choice.options.mock.lastCall![0]).not.toBe(numeric.config.DEFAULT_CONFIG);
        });

        it('should say so when its options cannot be loaded', async () => {
            vi.spyOn(console, 'error').mockImplementation(() => undefined);
            const choice = choiceOf(numeric);
            choice.options.mockRejectedValueOnce(new Error('offline'));

            await addChosen(choice);

            expect(TestBed.inject(ToastService).error).toHaveBeenCalledWith('The options could not be loaded. Try again.');
            expect(gridMock.grid.addWidget).not.toHaveBeenCalled();
        });

        it('should say there is no room before showing its options', async () => {
            gridMock.grid.isAreaEmpty.mockReturnValue(false);

            const choice = await add(numeric);

            expect(choice.options).not.toHaveBeenCalled();
            expect(TestBed.inject(ToastService).error).toHaveBeenCalledTimes(1);
        });

        it('should show the options of a new group as a container, then add it empty', async () => {
            const choice = await add(group);

            expect(choice.options).toHaveBeenCalledWith(expect.objectContaining({ title: 'Group', color: 'contrast' }), 'Container Options');
            expect(gridMock.grid.addWidget.mock.lastCall?.[0]).toMatchObject({ component: 'group-widget', subGridOpts: { children: [] } });
        });
    });

    it('should put a new widget higher when the press is just above another widget', async () => {
        mockDashboardService.isEditMode.set(true);
        // A widget takes the rows from 10: the press is on row 9, the last free one.
        gridMock.grid.isAreaEmpty.mockImplementation((_x: number, y: number, _w: number, h: number) => y + h <= 10);
        const label = { name: 'Label', selector: 'widget-label', minWidth: 2, minHeight: 2, defaultWidth: 6, defaultHeight: 4, config: { DEFAULT_CONFIG: { title: 'Default' } } };

        await (component as unknown as {
            addWidgetToGrid: (grid: unknown, choice: unknown, x: number, y: number) => Promise<void>;
        }).addWidgetToGrid(gridMock.grid, choiceOf(label), 3, 9);

        expect(gridMock.grid.addWidget.mock.lastCall?.[0]).toMatchObject({ x: 3, y: 6, w: 6, h: 4 });
    });

    describe('adding a widget near the right edge', () => {
        const label = { name: 'Label', selector: 'widget-label', minWidth: 2, minHeight: 2, defaultWidth: 6, defaultHeight: 4, config: { DEFAULT_CONFIG: { title: 'Default' } } };
        const add = (widget: typeof label, x: number) => (component as unknown as {
            addWidgetToGrid: (grid: unknown, choice: unknown, x: number, y: number) => Promise<void>;
        }).addWidgetToGrid(gridMock.grid, choiceOf(widget), x, 0);

        beforeEach(() => mockDashboardService.isEditMode.set(true));

        it('should start further left when there is room, at its default size', async () => {
            await add(label, 21);

            expect(gridMock.grid.addWidget.mock.lastCall?.[0]).toMatchObject({ x: 18, y: 0, w: 6, h: 4 });
        });

        it('should keep to the columns that are left when the others are taken', async () => {
            gridMock.grid.isAreaEmpty.mockImplementation((x: number) => x >= 21);

            await add(label, 21);

            expect(gridMock.grid.addWidget.mock.lastCall?.[0]).toMatchObject({ x: 21, y: 0, w: 3, h: 4 });
        });

        it('should use the whole width of a container that is narrower than the default size', async () => {
            gridMock.grid.getColumn.mockReturnValue(8);

            await add({ ...label, minWidth: 8, defaultWidth: 10 }, 3);

            expect(gridMock.grid.addWidget.mock.lastCall?.[0]).toMatchObject({ x: 0, y: 0, w: 8, h: 4 });
        });

        it('should refuse a widget that needs more columns', async () => {
            gridMock.grid.isAreaEmpty.mockImplementation((x: number) => x >= 21);

            await add({ ...label, minWidth: 4 }, 21);

            expect(gridMock.grid.addWidget).not.toHaveBeenCalled();
            expect(TestBed.inject(ToastService).error).toHaveBeenCalledTimes(1);
        });
    });

    it.each([
        ['its group was deleted', undefined, true],
        ['the edit has ended', {}, false]
    ])('should tell the user instead of adding a widget when %s meanwhile, and close the dialog', async (_, engine, isEditMode) => {
        mockDashboardService.isEditMode.set(isEditMode);
        const choice = choiceOf({ name: 'Label', selector: 'widget-label' });

        await (component as unknown as {
            addChosenWidget: (grid: unknown, choice: unknown, x: number, y: number) => Promise<void>;
        }).addChosenWidget({ ...gridMock.grid, engine }, choice, 0, 0);

        expect(gridMock.grid.addWidget).not.toHaveBeenCalled();
        expect(TestBed.inject(ToastService).error).toHaveBeenCalledTimes(1);
        expect(choice.close).toHaveBeenCalledTimes(1);
    });

    it('should duplicate a widget with its config', () => {
        const sourceConfig = { title: 'Source' };
        const item = {
            gridstackNode: {
                w: 2,
                h: 2,
                component: 'widget-host2',
                props: {
                    widgetProperties: {
                        type: 'widget-numeric',
                        config: sourceConfig
                    }
                }
            }
        };

        (component as unknown as {
            duplicateWidget: (node: unknown) => void;
        }).duplicateWidget(item);

        const duplicatedWidget = vi.mocked(gridMock.grid.addWidget).mock.lastCall?.[0];
        expect(duplicatedWidget).toBeDefined();
        expect(duplicatedWidget!.component).toBe('widget-host2');
        expect(duplicatedWidget!.props.widgetProperties.config).toEqual(sourceConfig);
    });

    it('should paste the copied widget with its config', () => {
        mockDashboardService.isEditMode.set(true);
        mockDashboardService.widgetClipboard.set({
            w: 2,
            h: 3,
            component: 'widget-host2',
            props: {
                widgetProperties: {
                    type: 'widget-numeric',
                    config: { title: 'Clipboard' }
                }
            }
        });

        (component as unknown as {
            pasteCopiedWidget: (grid: unknown, x: number, y: number) => void;
        }).pasteCopiedWidget(gridMock.grid, 1, 1);

        const pastedWidget = vi.mocked(gridMock.grid.addWidget).mock.lastCall?.[0];
        expect(pastedWidget).toBeDefined();
        expect(pastedWidget!.props.widgetProperties.config).toEqual({ title: 'Clipboard' });
    });

    it('should not add a widget when add-widget dialog is canceled', () => {
        vi.spyOn(component as unknown as {
            addWidgetToGrid: () => void;
        }, 'addWidgetToGrid');

        (component as unknown as {
            openAddWidgetDialog: (grid: unknown, x: number, y: number) => void;
        }).openAddWidgetDialog(gridMock.grid, 1, 1);

        expect((component as unknown as {
            addWidgetToGrid: Mock;
        }).addWidgetToGrid).not.toHaveBeenCalled();
    });

    it('should copy widget without creating a new grid item', () => {
        const actionStream = mockDashboardService.widgetAction$ as Subject<{
            id: string;
            operation: string;
        }>;
        const existingNode = { id: 'widget-copy-id' };
        gridMock.grid.getGridItems.mockReturnValue([
            { gridstackNode: existingNode }
        ]);

        component.ngAfterViewInit();
        actionStream.next({ id: 'widget-copy-id', operation: 'copy' });

        expect(mockDashboardService.setWidgetClipboardFromNode).toHaveBeenCalledWith(existingNode);
        expect(gridMock.grid.addWidget).not.toHaveBeenCalled();
    });

    describe('widgets in a group', () => {
        const widgetProps = (uuid: string, type = 'widget-label') => ({ widgetProperties: { type, uuid, config: { title: uuid } } });
        const act = (id: string, operation: string) =>
            (mockDashboardService.widgetAction$ as Subject<{ id: string; operation: string }>).next({ id, operation });
        const children = [
            { id: 'child-1', x: 0, y: 0, w: 5, h: 8, component: 'widget-host2', props: widgetProps('child-1') },
            { id: 'child-2', x: 6, y: 4, w: 3, h: 4, component: 'widget-host2', props: widgetProps('child-2') }
        ];
        let subGrid: { getGridItems: Mock; willItFit: Mock; addWidget: Mock; removeWidget: Mock; save: Mock };
        let childItem: { gridstackNode: unknown };
        let groupItem: { gridstackNode: unknown };

        beforeEach(() => {
            subGrid = {
                getGridItems: vi.fn(() => [childItem]),
                willItFit: vi.fn().mockReturnValue(true),
                addWidget: vi.fn(),
                removeWidget: vi.fn(),
                save: vi.fn(() => children)
            };
            childItem = { gridstackNode: { ...children[0], grid: subGrid } };
            groupItem = {
                gridstackNode: {
                    id: 'group', w: 12, h: 10, component: 'group-widget', grid: gridMock.grid,
                    props: widgetProps('group', 'group-widget'), subGrid, subGridOpts: { children: [] }
                }
            };
            gridMock.grid.getGridItems.mockReturnValue([groupItem]);
            component.ngAfterViewInit();
        });

        it('should duplicate a grouped widget in its group', () => {
            act('child-1', 'duplicate');

            const copy = subGrid.addWidget.mock.lastCall?.[0];
            expect(copy.props.widgetProperties.config).toEqual({ title: 'child-1' });
            expect(copy.id).not.toBe('child-1');
            expect(gridMock.grid.addWidget).not.toHaveBeenCalled();
        });

        it('should copy a grouped widget', () => {
            act('child-1', 'copy');

            expect(mockDashboardService.setWidgetClipboardFromNode).toHaveBeenCalledWith(childItem.gridstackNode);
            expect(subGrid.removeWidget).not.toHaveBeenCalled();
        });

        it.each(['cut', 'delete'])('should %s a grouped widget from its group', operation => {
            act('child-1', operation);

            expect(mockDashboardService.setWidgetClipboardFromNode).toHaveBeenCalledTimes(operation === 'cut' ? 1 : 0);
            expect(subGrid.removeWidget).toHaveBeenCalledExactlyOnceWith(childItem);
            expect(gridMock.grid.removeWidget).not.toHaveBeenCalled();
        });

        describe('a press on an empty area of the group', () => {
            const choose = (operation: 'add' | 'paste') =>
                (mockDashboardService.widgetAction$ as Subject<unknown>).next({ id: 'group', operation, point: { x: 120, y: 80 } });

            beforeEach(() => {
                mockDashboardService.isEditMode.set(true);
                Object.assign(subGrid, {
                    getCellFromPixel: vi.fn().mockReturnValue({ x: 3, y: 2 }),
                    getColumn: () => 12,
                    opts: { maxRow: 9 },
                    engine: {},
                    isAreaEmpty: () => true
                });
            });

            it('should paste the copied widget there', () => {
                mockDashboardService.widgetClipboard.set({ w: 4, h: 5, component: 'widget-host2', props: widgetProps('clipboard') });

                choose('paste');

                expect(subGrid.addWidget.mock.lastCall?.[0]).toMatchObject({ x: 3, y: 2, w: 4, h: 5 });
                expect(gridMock.grid.addWidget).not.toHaveBeenCalled();
            });

            it('should tell the user when the edit has ended before they paste', () => {
                mockDashboardService.widgetClipboard.set({ w: 4, h: 5, component: 'widget-host2', props: widgetProps('clipboard') });
                mockDashboardService.isEditMode.set(false);

                choose('paste');

                expect(subGrid.addWidget).not.toHaveBeenCalled();
                expect(mockDashboardService.clearWidgetClipboard).not.toHaveBeenCalled();
                expect(TestBed.inject(ToastService).error).toHaveBeenCalledTimes(1);
            });

            it('should add a new widget there', async () => {
                vi.mocked(TestBed.inject(DialogService).openAddWidgetDialog).mockImplementation(handle => void handle(choiceOf(
                    { name: 'Label', selector: 'widget-label', minWidth: 1, minHeight: 2, defaultWidth: 4, defaultHeight: 4, config: { DEFAULT_CONFIG: { title: 'Default' } } }) as unknown as IWidgetChoice));

                choose('add');

                await vi.waitFor(() => expect(subGrid.addWidget.mock.lastCall?.[0]).toMatchObject({ x: 3, y: 2, w: 4, h: 4 }));
                expect(gridMock.grid.addWidget).not.toHaveBeenCalled();
            });
        });

        it('should duplicate a group with its current widgets, all with new UUIDs', () => {
            act('group', 'duplicate');

            const copy = gridMock.grid.addWidget.mock.lastCall?.[0];
            const copies = copy.subGridOpts.children;
            expect(copies.map(({ x, y, w, h }: typeof children[0]) => [x, y, w, h])).toEqual([[0, 0, 5, 8], [6, 4, 3, 4]]);
            const ids = [copy.id, copies[0].id, copies[1].id];
            expect(new Set([...ids, 'group', 'child-1', 'child-2']).size).toBe(6);
            expect([copy, ...copies].map(widget => widget.props.widgetProperties.uuid)).toEqual(ids);
            expect(children.map(child => child.id)).toEqual(['child-1', 'child-2']);
        });

        it('should give the clipboard the current widgets of a cut group, then remove it', () => {
            act('group', 'cut');

            const copied = vi.mocked(mockDashboardService.setWidgetClipboardFromNode).mock.lastCall?.[0];
            expect(copied?.subGridOpts?.children).toEqual(children);
            expect(gridMock.grid.removeWidget).toHaveBeenCalledExactlyOnceWith(groupItem);
        });

        it('should paste a group with its widgets, all with new UUIDs', () => {
            mockDashboardService.isEditMode.set(true);
            mockDashboardService.widgetClipboard.set({
                w: 12, h: 10, component: 'group-widget', props: widgetProps('clipboard', 'group-widget'), subGridOpts: { children }
            });

            (component as unknown as { pasteCopiedWidget: (grid: unknown, x: number, y: number) => void }).pasteCopiedWidget(gridMock.grid, 3, 4);

            const pasted = gridMock.grid.addWidget.mock.lastCall?.[0];
            expect(pasted).toMatchObject({ x: 3, y: 4, w: 12, h: 10 });
            const ids = [pasted.id, ...pasted.subGridOpts.children.map((child: { id: string }) => child.id)];
            expect(new Set([...ids, 'clipboard', 'child-1', 'child-2']).size).toBe(6);
            expect(mockDashboardService.clearWidgetClipboard).toHaveBeenCalled();
        });

        it.each(['group', 'child-1'])('should not shrink %s when its copy does not fit, but tell the user', id => {
            gridMock.grid.willItFit.mockReturnValue(false);
            subGrid.willItFit.mockReturnValue(false);

            act(id, 'duplicate');

            expect(gridMock.grid.addWidget).not.toHaveBeenCalled();
            expect(subGrid.addWidget).not.toHaveBeenCalled();
            expect(TestBed.inject(ToastService).error).toHaveBeenCalledTimes(1);
        });
    });

    describe('a widget moved over a group', () => {
        const rect = (x: number, y: number, width: number, height: number) => () => new DOMRect(x, y, width, height);
        const onKey = vi.fn();
        let dragged: HTMLElement;
        let group: { el: HTMLElement; subGrid: object; locked?: boolean };

        const startDrag = (fits: boolean) => {
            const canTake = vi.fn().mockReturnValue(fits);
            vi.spyOn(component as unknown as { getGroup: () => unknown }, 'getGroup').mockReturnValue({ canTake });
            (component as unknown as { onDragStart: (e: unknown) => void }).onDragStart({ el: dragged });
        };

        beforeEach(() => {
            onKey.mockReset();
            onKey.mockImplementation(() => dragged.classList.remove('ui-draggable-dragging')); // as gridstack does
            document.addEventListener('keydown', onKey);
            dragged = document.body.appendChild(document.createElement('div'));
            dragged.className = 'ui-draggable-dragging';
            group = { el: document.createElement('div'), subGrid: { engine: { nodes: [] }, cellHeight: vi.fn() } };
            group.el.getBoundingClientRect = rect(0, 0, 200, 200);
            Object.assign(gridMock.grid, { engine: { nodes: [group, { el: document.createElement('div') }] } });
        });

        afterEach(() => {
            document.removeEventListener('keydown', onKey);
            dragged.remove();
        });

        it('should go back to its place when the group has no room for it', async () => {
            dragged.getBoundingClientRect = rect(50, 50, 100, 100);
            startDrag(false);
            expect(group.locked).toBe(true);

            document.dispatchEvent(new Event('mouseup', { bubbles: true }));

            expect(onKey.mock.calls.map(([event]) => event.key)).toEqual(['Escape']);
            await vi.waitFor(() => expect(TestBed.inject(DragStateService).isDragging()).toBe(false));
            expect(group.locked).toBeUndefined();
        });

        it('should mark the group only while it has no room and the widget is over it', () => {
            const isMarked = () => group.el.classList.contains('kip-group-full');
            dragged.getBoundingClientRect = rect(50, 50, 100, 100);
            startDrag(false);
            expect(isMarked()).toBe(false);

            document.dispatchEvent(new Event('mousemove', { bubbles: true }));
            expect(isMarked()).toBe(true);

            dragged.getBoundingClientRect = rect(190, 50, 100, 100);
            document.dispatchEvent(new Event('mousemove', { bubbles: true }));
            expect(isMarked()).toBe(false);

            dragged.getBoundingClientRect = rect(50, 50, 100, 100);
            document.dispatchEvent(new Event('mousemove', { bubbles: true }));
            document.dispatchEvent(new Event('mouseup', { bubbles: true }));
            expect(isMarked()).toBe(false);
        });

        it('should push the group away when it is a group too', () => {
            dragged.getBoundingClientRect = rect(50, 50, 100, 100);
            Object.assign(dragged, { gridstackNode: { subGrid: {} } });
            startDrag(false);
            expect(group.locked).toBeUndefined();

            document.dispatchEvent(new Event('mouseup', { bubbles: true }));

            expect(onKey).not.toHaveBeenCalled();
        });

        it('should keep moving when another finger is lifted', () => {
            dragged.getBoundingClientRect = rect(50, 50, 100, 100);
            startDrag(false);

            document.body.dispatchEvent(new Event('touchend', { bubbles: true }));

            expect(onKey).not.toHaveBeenCalled();
            expect(group.locked).toBe(true);
            expect(TestBed.inject(DragStateService).isDragging()).toBe(true);

            dragged.dispatchEvent(new Event('mouseup', { bubbles: true })); // gridstack's, for the finger that moves the widget
            expect(onKey).toHaveBeenCalledTimes(1);
        });

        it('should go back when released over a full group inside a group that has room', () => {
            const inner: typeof group = { el: document.createElement('div'), subGrid: { engine: { nodes: [] }, cellHeight: vi.fn() } };
            inner.el.getBoundingClientRect = rect(0, 0, 150, 150);
            group.subGrid = { engine: { nodes: [inner] }, cellHeight: vi.fn() };
            dragged.getBoundingClientRect = rect(50, 50, 50, 50);
            vi.spyOn(component as unknown as { getGroup: (el: HTMLElement) => unknown }, 'getGroup')
                .mockImplementation(el => ({ canTake: () => el === group.el }));
            (component as unknown as { onDragStart: (e: unknown) => void }).onDragStart({ el: dragged });
            expect([group.locked, inner.locked]).toEqual([undefined, true]);

            document.dispatchEvent(new Event('mouseup', { bubbles: true }));

            expect(onKey).toHaveBeenCalledTimes(1);
        });

        it('should stay where it is released beside that group', () => {
            dragged.getBoundingClientRect = rect(190, 50, 100, 100);
            startDrag(false);

            document.dispatchEvent(new Event('mouseup', { bubbles: true }));

            expect(onKey).not.toHaveBeenCalled();
        });

        it('should be left to gridstack when the group has room for it', () => {
            dragged.getBoundingClientRect = rect(50, 50, 100, 100);
            startDrag(true);

            document.dispatchEvent(new Event('mouseup', { bubbles: true }));

            expect(group.locked).toBeUndefined();
            expect(onKey).not.toHaveBeenCalled();
        });
    });

    it.each([
        { corner: 'top right', at: { clientX: 292, clientY: 212 }, moves: { left: false, top: true } },
        { corner: 'bottom left', at: { clientX: 110, clientY: 345 }, moves: { left: true, top: false } }
    ])('should tell a group that its $corner corner is held', ({ at, moves }) => {
        const group = { startResize: vi.fn() };
        vi.spyOn(component as unknown as { getGroup: () => unknown }, 'getGroup').mockReturnValue(group);
        const el = document.createElement('div');
        el.getBoundingClientRect = () => new DOMRect(100, 200, 200, 150);

        (component as unknown as { onResizeStart: (e: unknown) => void }).onResizeStart({ event: at, el });

        expect(group.startResize).toHaveBeenCalledExactlyOnceWith(moves);
    });

    describe('a press on a widget in edit mode', () => {
        const press = (target: Element) =>
            (fixture.debugElement.query(By.directive(EditKeysDirective)).injector.get(EditKeysDirective) as unknown as { onPress: (e: unknown) => void })
                .onPress({ target, pointerType: 'touch' });
        const chosen = () => [...document.querySelectorAll('.kip-in-use')].map(item => item.id);
        const shown = () => [...document.querySelectorAll('.kip-handles-out')].map(item => item.id);
        let items: HTMLElement[];
        const setSmall = (item: HTMLElement, isSmall: boolean) =>
            (item.firstElementChild as HTMLElement).style.setProperty('--kip-handles-fit', isSmall ? '0' : '1');

        /** The test ResizeObserver gives a size each time it is asked to observe. */
        const sizeChanged = () => (component as unknown as { _itemSize: ResizeObserver })._itemSize.observe(items[0]);

        beforeEach(() => {
            mockDashboardService.isEditMode.set(true);
            Object.assign(gridMock.grid, { el: document.body });
            TestBed.tick();
            items = ['small', 'smallToo', 'large'].map(id => {
                const item = document.body.appendChild(document.createElement('div'));
                item.id = id;
                item.className = 'grid-stack-item';
                item.appendChild(document.createElement('div')).className = 'grid-stack-item-content';
                item.getAnimations = () => [];
                setSmall(item, id !== 'large');
                return item;
            });
        });

        afterEach(() => items.forEach(item => item.remove()));

        it('should choose one widget at a time, and show the controls of a small one around it', () => {
            const [small, smallToo, large] = items;
            press(small.firstElementChild!);
            expect(chosen()).toEqual(['small']);
            expect(shown()).toEqual(['small']);
            press(smallToo);
            expect(chosen()).toEqual(['smallToo']);
            expect(shown()).toEqual(['smallToo']);
            press(large);
            expect(chosen()).toEqual(['large']);
            expect(shown()).toEqual([]);
        });

        it('should choose none for a press beside the widgets, or at the end of the edit', () => {
            const [small] = items;
            press(small);
            press(document.body);
            expect([...chosen(), ...shown()]).toEqual([]);

            TestBed.tick();
            press(small);
            mockDashboardService.isEditMode.set(false);
            TestBed.tick();
            expect([...chosen(), ...shown()]).toEqual([]);
        });

        it('should keep a moved widget chosen, with its controls around it at its new place', async () => {
            const [small] = items;
            const host = component as unknown as { onDragStart: (e: unknown) => void; onDragStop: (e: unknown) => void };
            press(small);
            host.onDragStart({ el: small });
            expect(chosen()).toEqual(['small']);

            host.onDragStop({ el: small });
            await Promise.resolve();
            expect(chosen()).toEqual(['small']);
            expect(shown()).toEqual(['small']);
        });

        it('should place the controls of a small widget again when it is dropped in or out of a group', async () => {
            const [small] = items;
            const handle = small.appendChild(document.createElement('div'));
            handle.className = 'ui-resizable-handle ui-resizable-nw';
            handle.getBoundingClientRect = () => new DOMRect(0, 0, 0, 0); // on the dashboard
            press(small);
            (component as unknown as { onDragStart: (e: unknown) => void }).onDragStart({ el: small });
            handle.getBoundingClientRect = () => new DOMRect(10, 10, 44, 44); // off it, at the new place

            document.dispatchEvent(new Event('mouseup', { bubbles: true })); // gridstack sends no dragstop then
            await Promise.resolve();

            expect(small.style.getPropertyValue('--kip-handle-nw-display')).toBe('none');
            expect(chosen()).toEqual(['small']);
        });

        it('should let the second tap of a double tap reach what is under the controls it has just shown', () => {
            vi.useFakeTimers();
            press(items[2]);
            expect(items[2].classList).toContain('kip-just-in-use');

            vi.advanceTimersByTime(300);
            expect(items[2].classList).not.toContain('kip-just-in-use');
            expect(chosen()).toEqual(['large']);
            vi.useRealTimers();
        });

        it('should keep it, and place its controls again, when it changes size with the dashboard', async () => {
            const [small] = items;
            press(small);
            let moved = () => {};
            small.getAnimations = () => [{ finished: new Promise<void>(resolve => { moved = resolve; }) } as unknown as Animation];
            setSmall(small, false);
            sizeChanged();
            await Promise.resolve();
            expect(shown()).toEqual(['small']); // still on its way

            moved();
            await vi.waitFor(() => expect(shown()).toEqual([]));
            expect(chosen()).toEqual(['small']);
        });

        it('should leave the controls alone while it is dragged', async () => {
            const [small] = items;
            press(small);
            await Promise.resolve();
            TestBed.inject(DragStateService).isDragging.set(true);
            setSmall(small, false);
            sizeChanged();
            await Promise.resolve();
            expect(shown()).toEqual(['small']);
        });

        it('should leave none in use once it is deleted', () => {
            press(items[0]);
            privateApi.deleteWidget(items[0]);
            expect([...chosen(), ...shown()]).toEqual([]);
        });

        it('should put them away once a resize has given the widget room', async () => {
            const [small] = items;
            const stopResize = () => (component as unknown as { onResizeStop: (e: unknown) => void }).onResizeStop({ el: small });
            press(small);
            stopResize();
            await Promise.resolve();
            expect(shown()).toEqual(['small']);

            setSmall(small, false);
            stopResize();
            await vi.waitFor(() => expect(shown()).toEqual([]));
            expect(chosen()).toEqual(['small']);
        });

        it('should do nothing on a locked dashboard', () => {
            mockDashboardService.isEditMode.set(false);
            TestBed.tick();
            press(items[0]);
            expect([...chosen(), ...shown()]).toEqual([]);
        });
    });

    describe('paste at a place that is too small', () => {
        const paste = (x: number, y: number) =>
            (component as unknown as { pasteCopiedWidget: (grid: unknown, x: number, y: number) => void }).pasteCopiedWidget(gridMock.grid, x, y);

        beforeEach(() => {
            mockDashboardService.isEditMode.set(true);
            mockDashboardService.widgetClipboard.set({
                w: 4, h: 5, component: 'widget-host2',
                props: { widgetProperties: { type: 'widget-label', uuid: 'clipboard', config: {} } }
            });
        });

        it('should keep the size and use the nearest free place', () => {
            paste(13, 22);

            expect(gridMock.grid.addWidget.mock.lastCall?.[0]).toMatchObject({ x: 13, y: 19, w: 4, h: 5 });
            expect(mockDashboardService.clearWidgetClipboard).toHaveBeenCalled();
        });

        it('should open the menus without checking the place first', () => {
            gridMock.grid.isAreaEmpty.mockReturnValue(false);
            const sheet = vi.spyOn(TestBed.inject(MatBottomSheet), 'open')
                .mockReturnValueOnce({ afterDismissed: () => of(undefined) } as unknown as ReturnType<MatBottomSheet['open']>)
                .mockReturnValueOnce({ afterDismissed: () => of('add') } as unknown as ReturnType<MatBottomSheet['open']>);
            const press = () => (component as unknown as { addNewWidget: (point: GesturePoint) => void })
                .addNewWidget({ x: 1, y: 1 });

            press();
            expect(sheet).toHaveBeenCalledExactlyOnceWith(DashboardClipboardBottomSheetComponent);
            expect(TestBed.inject(ToastService).error).not.toHaveBeenCalled();

            press();
            expect(TestBed.inject(DialogService).openAddWidgetDialog).toHaveBeenCalledTimes(1);
            expect(TestBed.inject(ToastService).error).not.toHaveBeenCalled();
        });

        it('should keep the clipboard and tell the user when no place is free', () => {
            gridMock.grid.isAreaEmpty.mockReturnValue(false);

            paste(13, 22);

            expect(gridMock.grid.addWidget).not.toHaveBeenCalled();
            expect(mockDashboardService.clearWidgetClipboard).not.toHaveBeenCalled();
            expect(TestBed.inject(ToastService).error).toHaveBeenCalledTimes(1);
        });
    });

    it('should move the view of a widget dropped in another grid to that grid', () => {
        const hostView = {};
        const container = { indexOf: vi.fn().mockReturnValue(-1), insert: vi.fn() };
        const node = { el: { _gridItemComp: { ref: { hostView } } }, grid: { el: { _gridComp: { container } } } };

        (component as unknown as { onGridItemsAdded: (e: unknown) => void }).onGridItemsAdded({ nodes: [node] });

        expect(container.insert).toHaveBeenCalledExactlyOnceWith(hostView);
    });

    it('should render empty locked dashboard with customize action and help action', () => {
        mockDashboardService.isEditMode.set(false);
        gridMock.grid.getGridItems.mockReturnValue([]);

        fixture.detectChanges();

        const root = fixture.nativeElement as HTMLElement;
        const emptyState = root.querySelector('.dashboard-empty-state-container');
        const customizeButton = root.querySelector('.empty-state-button');
        const helpButton = root.querySelector('.empty-state-help-button');

        expect(emptyState).toBeTruthy();
        expect(customizeButton?.textContent).toContain('Unlock and Customize');
        expect(helpButton?.textContent).toContain('Get Help');
    });

    it('should render empty dashboard edit state long-press guidance and hide customize button', () => {
        mockDashboardService.isEditMode.set(true);
        gridMock.grid.getGridItems.mockReturnValue([]);

        fixture.detectChanges();

        const root = fixture.nativeElement as HTMLElement;
        const guidance = root.textContent ?? '';
        const customizeButton = root.querySelector('.empty-state-button');

        expect(guidance).toContain('Long press/click and hold anywhere');
        expect(customizeButton).toBeFalsy();
    });

    it.each(['gridstack', '.dashboard-empty-state-container'])('changes the dashboard with a swipe on %s', selector => {
        gridMock.grid.getGridItems.mockReturnValue([]);
        fixture.detectChanges();
        const surface = fixture.debugElement.query(By.css(selector));

        surface.triggerEventHandler('swipeup');
        expect(mockDashboardService.navigateToPreviousDashboard).toHaveBeenCalledTimes(1);
        expect(mockDashboardService.navigateToNextDashboard).not.toHaveBeenCalled();

        surface.triggerEventHandler('swipedown');
        expect(mockDashboardService.navigateToPreviousDashboard).toHaveBeenCalledTimes(1);
        expect(mockDashboardService.navigateToNextDashboard).toHaveBeenCalledTimes(1);
    });

    it('should open add widget flow on empty-state press in edit mode', () => {
        mockDashboardService.isEditMode.set(true);
        gridMock.grid.getGridItems.mockReturnValue([]);

        const openAddWidgetDialogSpy = vi.spyOn(component as unknown as {
            openAddWidgetDialog: (grid: unknown, x: number, y: number) => void;
        }, 'openAddWidgetDialog').mockImplementation(() => undefined);

        fixture.detectChanges();

        const overlay = fixture.debugElement.query(By.css('.dashboard-empty-state-container'));
        overlay.triggerEventHandler('press', { x: 120, y: 240 });

        expect(openAddWidgetDialogSpy).toHaveBeenCalledWith(gridMock.grid, 1, 1);
    });

    it('should add the widget at the pressed cell when the dashboard sits beside the chartplotter', () => {
        mockDashboardService.isEditMode.set(true);
        // A grid 480 px from the window's left edge, with 20 px cells. The press point is in the window, so
        // only gridstack's measure of the grid in the window finds the pressed cell; its other measure, from
        // the grid's parent, ignores the chartplotter.
        const gridLeft = 480;
        gridMock.grid.getCellFromPixel.mockImplementation(
            (position: { left: number; top: number }, measureInWindow = false) => ({
                x: Math.floor((position.left - (measureInWindow ? gridLeft : 0)) / 20),
                y: Math.floor(position.top / 20)
            })
        );
        const openAddWidgetDialogSpy = vi.spyOn(component as unknown as {
            openAddWidgetDialog: (grid: unknown, x: number, y: number) => void;
        }, 'openAddWidgetDialog').mockImplementation(() => undefined);

        (component as unknown as { addNewWidget: (point: GesturePoint) => void }).addNewWidget({ x: gridLeft + 50, y: 30 });

        expect(openAddWidgetDialogSpy).toHaveBeenCalledWith(gridMock.grid, 2, 1);
    });

    it('should ignore empty-state press when locked', () => {
        mockDashboardService.isEditMode.set(false);
        gridMock.grid.getGridItems.mockReturnValue([]);

        const openAddWidgetDialogSpy = vi.spyOn(component as unknown as {
            openAddWidgetDialog: (grid: unknown, x: number, y: number) => void;
        }, 'openAddWidgetDialog').mockImplementation(() => undefined);

        fixture.detectChanges();

        const overlay = fixture.debugElement.query(By.css('.dashboard-empty-state-container'));
        overlay.triggerEventHandler('press', { x: 12, y: 24 });

        expect(openAddWidgetDialogSpy).not.toHaveBeenCalled();
    });

    it('should end the drag on pointer release, as gridstack sends no dragstop for a drop in another grid', async () => {
        const drag = TestBed.inject(DragStateService);
        (component as unknown as { onInteractionStart: () => void }).onInteractionStart();
        expect(drag.isDragging()).toBe(true);

        document.dispatchEvent(new Event('mouseup'));

        await vi.waitFor(() => expect(drag.isDragging()).toBe(false));
    });

    it('should not leave the app in a drag when the page is left during one', () => {
        const drag = TestBed.inject(DragStateService);
        (component as unknown as { onInteractionStart: () => void }).onInteractionStart();

        fixture.destroy();

        expect(drag.isDragging()).toBe(false);
    });

    it('should add a widget from a long press on the grid, but not on one of its widgets', () => {
        mockDashboardService.isEditMode.set(true);
        fixture.detectChanges();
        const add = vi.spyOn(component as unknown as { openAddWidgetDialog: () => void }, 'openAddWidgetDialog')
            .mockImplementation(() => undefined);
        const grid: HTMLElement = fixture.nativeElement.querySelector('gridstack');
        const item = grid.appendChild(document.createElement('div'));
        item.className = 'grid-stack-item';
        item.getAnimations = () => [];
        const longPress = (target: HTMLElement) => {
            vi.useFakeTimers();
            target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, isPrimary: true, pointerType: 'touch' }));
            vi.advanceTimersByTime(1000);
            vi.useRealTimers();
        };

        longPress(item);
        expect(add).not.toHaveBeenCalled();

        longPress(grid);
        expect(add).toHaveBeenCalledTimes(1);
    });

    const gridChanged = () => (component as unknown as { onGridItemsChanged(): void }).onGridItemsChanged();

    describe('from the keyboard', () => {
        const request = (what: 'add' | 'save' | 'cancel') => (mockDashboardService.editRequest$ as unknown as Subject<string>).next(what);
        const step = (item: unknown, resize: boolean) =>
            (component as unknown as { moveOrResize: (step: object) => void }).moveOrResize({ item, dx: 1, dy: 0, resize });

        beforeEach(() => {
            mockDashboardService.isEditMode.set(true);
            component.ngAfterViewInit();
        });

        it('should add a widget where there is room, when the first cell is taken', async () => {
            gridMock.grid.isAreaEmpty.mockImplementation((x: number, y: number) => x >= 6 && y >= 2);
            vi.mocked(TestBed.inject(DialogService).openAddWidgetDialog).mockImplementation(handle => void handle(choiceOf(
                { name: 'Label', selector: 'widget-label', minWidth: 1, minHeight: 2, defaultWidth: 4, defaultHeight: 4, config: { DEFAULT_CONFIG: {} } }) as unknown as IWidgetChoice));

            request('add');

            await vi.waitFor(() => expect(gridMock.grid.addWidget).toHaveBeenCalledWith(expect.objectContaining({ x: 6, y: 2, w: 4, h: 4 })));
        });

        it('should save the edit, and end it', () => {
            privateApi.loadDashboard(0);

            request('save');

            expect(mockDashboardService.saveLayout).toHaveBeenCalledTimes(1);
            expect(mockDashboardService.setEditMode).toHaveBeenCalledWith(false);
            expect(mockDashboardService.notifyLayoutEditSaved).toHaveBeenCalledTimes(1);
        });

        it('should cancel the edit', () => {
            request('cancel');

            expect(mockDashboardService.setEditMode).toHaveBeenCalledWith(false);
            expect(mockDashboardService.notifyLayoutEditCanceled).toHaveBeenCalledTimes(1);
        });

        it('should move a widget by one cell, and resize it', () => {
            const update = vi.fn();
            const grid = { update, getColumn: () => 24, opts: { maxRow: 24 }, engine: { collide: () => undefined } };
            const item = Object.assign(document.createElement('div'), { gridstackNode: { x: 2, y: 3, w: 4, h: 5, grid } });

            step(item, false);
            step(item, true);

            expect(update.mock.calls).toEqual([[item, { x: 3, y: 3 }], [item, { w: 5, h: 5 }]]);
        });
    });

    it('gives the edited widgets as a draft after each change: their datasets record before Save', () => {
        const edited = [{ id: 'chart' }, { id: 'group-1', subGridOpts: { children: [{ id: 'new-numeric' }] } }];
        gridMock.grid.save.mockReturnValue(edited);
        privateApi.loadDashboard(0);
        (mockDashboardService.isEditMode as WritableSignal<boolean>).set(true);

        gridChanged(); // a widget removed
        expect(mockDashboardService.draft()).toEqual({ id: 'd-0', widgets: edited });

        mockDashboardService.draft.set(null);
        mockDashboardService.draftChanged.set(1); // options saved
        TestBed.tick();
        expect(mockDashboardService.draft()).toEqual({ id: 'd-0', widgets: edited });
    });

    it('gives no draft outside an edit', () => {
        privateApi.loadDashboard(0);

        gridChanged();

        expect(mockDashboardService.draft()).toBeNull();
    });

    it('keeps an edit on its dashboard when the list changes, and ends it when that dashboard is deleted elsewhere', () => {
        privateApi.loadDashboard(0);
        (mockDashboardService.isEditMode as WritableSignal<boolean>).set(true);
        TestBed.tick();

        mockDashboardService.dashboards.set([{ id: 'other', configuration: [] }, { id: 'd-0', configuration: [] }]);
        TestBed.tick();
        expect(mockDashboardService.activeDashboard()).toBe(1);
        expect(mockDashboardService.setEditMode).not.toHaveBeenCalledWith(false);

        mockDashboardService.dashboards.set([{ id: 'other', configuration: [] }]);
        TestBed.tick();
        expect(mockDashboardService.setEditMode).toHaveBeenCalledWith(false);
        expect(TestBed.inject(ToastService).error).toHaveBeenCalledWith(expect.stringContaining('deleted on another device'));
    });

    it('shows the saved widgets again when an edit is cancelled', () => {
        const saved = [{ id: 'saved-chart' }];
        mockDashboardService.dashboards.set([{ id: 'd-0', configuration: saved }]);

        privateApi.cancelLayoutChanges();

        expect(gridMock.grid.load).toHaveBeenCalledWith(saved);
        expect(mockDashboardService.setEditMode).toHaveBeenCalledWith(false);
    });
});
