import type { Mock } from "vitest";
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Subject, of } from 'rxjs';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';

import { DashboardComponent } from './dashboard.component';
import { DashboardService } from '../../services/dashboard.service';
import { ToastService } from '../../services/toast.service';
import { PluginConfigClientService } from '../../services/plugin-config-client.service';
import { WidgetDatasetOrchestratorService } from '../../services/widget-dataset-orchestrator.service';
import { DialogService } from '../../services/dialog.service';
import { uiEventService } from '../../services/uiEvent.service';

interface DashboardComponentPrivateApi {
    saveDashboard: () => void;
    nextDashboard: () => void;
    previousDashboard: () => void;
    loadDashboard: (dashboardId: number) => void;
    deleteWidget: (item: unknown) => void;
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
    let mockDashboardService: DashboardService;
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
            removeWidget: Mock;
            getCellFromPixel: Mock;
        };
    };

    beforeEach(async () => {
        mockDashboardService = {
            updateConfiguration: vi.fn().mockName("DashboardService.updateConfiguration"),
            setStaticDashboard: vi.fn().mockName("DashboardService.setStaticDashboard"),
            notifyLayoutEditSaved: vi.fn().mockName("DashboardService.notifyLayoutEditSaved"),
            notifyLayoutEditCanceled: vi.fn().mockName("DashboardService.notifyLayoutEditCanceled"),
            navigateToNextDashboard: vi.fn().mockName("DashboardService.navigateToNextDashboard"),
            navigateToPreviousDashboard: vi.fn().mockName("DashboardService.navigateToPreviousDashboard"),
            setWidgetClipboardFromNode: vi.fn().mockName("DashboardService.setWidgetClipboardFromNode"),
            clearWidgetClipboard: vi.fn().mockName("DashboardService.clearWidgetClipboard"),
            isDashboardStatic: signal(true),
            activeDashboard: signal(0),
            dashboards: signal([{ id: 'd-0', configuration: [] }]),
            widgetClipboard: signal(null),
            widgetAction$: new Subject()
        } as unknown as DashboardService;

        const mockToastService = {
            show: vi.fn().mockName("ToastService.show")
        };
        const mockPluginConfigService = {
            getPlugin: vi.fn().mockName("PluginConfigClientService.getPlugin"),
            setPluginEnabled: vi.fn().mockName("PluginConfigClientService.setPluginEnabled")
        };
        const mockDatasetLifecycleService = {
            removeOwnedDatasets: vi.fn().mockName("WidgetDatasetOrchestratorService.removeOwnedDatasets"),
            removeOwnedDatasetsForNodes: vi.fn().mockName("WidgetDatasetOrchestratorService.removeOwnedDatasetsForNodes")
        };
        const mockDialogService = {
            openFrameDialog: vi.fn().mockName("DialogService.openFrameDialog")
        };
        mockDialogService.openFrameDialog.mockReturnValue(of(null));
        const mockUiEventService = {
            addHotkeyListener: vi.fn().mockName("uiEventService.addHotkeyListener"),
            removeHotkeyListener: vi.fn().mockName("uiEventService.removeHotkeyListener"),
            isDragging: signal(false)
        };

        await TestBed.configureTestingModule({
            imports: [DashboardComponent],
            providers: [
                provideRouter([]),
                { provide: DashboardService, useValue: mockDashboardService },
                { provide: ToastService, useValue: mockToastService },
                { provide: PluginConfigClientService, useValue: mockPluginConfigService },
                { provide: WidgetDatasetOrchestratorService, useValue: mockDatasetLifecycleService },
                { provide: DialogService, useValue: mockDialogService },
                { provide: uiEventService, useValue: mockUiEventService }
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
                addWidget: vi.fn().mockReturnValue({ gridstackNode: { subGrid: null, subGridOpts: {} } }),
                willItFit: vi.fn().mockReturnValue(true),
                isAreaEmpty: vi.fn().mockReturnValue(true),
                getGridItems: vi.fn().mockReturnValue([]),
                setStatic: vi.fn(),
                removeWidget: vi.fn(),
                getCellFromPixel: vi.fn().mockReturnValue({ x: 1, y: 1 })
            }
        };

        vi.spyOn(privateApi, '_gridstack').mockReturnValue(gridMock);
    });

    it('should create', () => {
        expect(component).toBeTruthy();
    });

    it('should save dashboard configuration', () => {
        privateApi.saveDashboard();

        expect(privateApi._gridstack().grid.save).toHaveBeenCalledWith(false, false);
        expect(mockDashboardService.updateConfiguration).toHaveBeenCalledWith(0, []);
    });

    it('should clone dashboard configuration before loading gridstack', () => {
        const configuration = [{ id: 'widget-1', x: 0, y: 0, w: 2, h: 2 }];
        mockDashboardService.dashboards.set([{ id: 'd-0', configuration }]);

        privateApi.loadDashboard(0);

        const loadedConfiguration = vi.mocked(gridMock.grid.load).mock.lastCall?.[0];
        expect(loadedConfiguration).toEqual(configuration);
        expect(loadedConfiguration).not.toBe(configuration);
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

    it('should navigate to next dashboard when static', () => {
        mockDashboardService.isDashboardStatic.set(true);

        privateApi.nextDashboard();

        expect(mockDashboardService.navigateToNextDashboard).toHaveBeenCalled();
    });

    it('should navigate to previous dashboard when static', () => {
        mockDashboardService.isDashboardStatic.set(true);

        privateApi.previousDashboard();

        expect(mockDashboardService.navigateToPreviousDashboard).toHaveBeenCalled();
    });

    it('should not navigate when dashboard is not static', () => {
        mockDashboardService.isDashboardStatic.set(false);

        privateApi.nextDashboard();

        expect(mockDashboardService.navigateToNextDashboard).not.toHaveBeenCalled();
    });

    it('should mark newly added host widget to auto-open options on create', () => {
        const widget = {
            name: 'Numeric',
            selector: 'widget-numeric',
            minWidth: 1,
            minHeight: 2,
            defaultWidth: 4,
            defaultHeight: 6
        };

        (component as unknown as {
            addWidgetToGrid: (w: unknown, x: number, y: number) => void;
        }).addWidgetToGrid(widget, 1, 1);

        const addedWidget = vi.mocked(gridMock.grid.addWidget).mock.lastCall?.[0];
        expect(addedWidget).toBeDefined();
        expect(addedWidget!.props.widgetProperties.autoOpenOptionsOnCreate).toBe(true);
    });

    it('should mark newly added group widget to auto-open options on create', () => {
        const widget = {
            name: 'Group Widget',
            selector: 'group-widget',
            minWidth: 1,
            minHeight: 2,
            defaultWidth: 3,
            defaultHeight: 4
        };

        (component as unknown as {
            addWidgetToGrid: (w: unknown, x: number, y: number) => void;
        }).addWidgetToGrid(widget, 1, 1);

        const addedWidget = vi.mocked(gridMock.grid.addWidget).mock.lastCall?.[0];
        expect(addedWidget).toBeDefined();
        expect(addedWidget!.props.widgetProperties.autoOpenOptionsOnCreate).toBe(true);
    });

    it('should not mark duplicated widget for auto-open options', () => {
        const sourceConfig = { displayName: 'Source' };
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
        expect(duplicatedWidget!.props.widgetProperties.autoOpenOptionsOnCreate).toBeUndefined();
    });

    it('should not mark pasted widget for auto-open options', () => {
        mockDashboardService.isDashboardStatic.set(false);
        mockDashboardService.widgetClipboard.set({
            w: 2,
            h: 3,
            component: 'widget-host2',
            props: {
                widgetProperties: {
                    type: 'widget-numeric',
                    config: { displayName: 'Clipboard' }
                }
            }
        });

        (component as unknown as {
            pasteCopiedWidget: (x?: number, y?: number) => void;
        }).pasteCopiedWidget(1, 1);

        const pastedWidget = vi.mocked(gridMock.grid.addWidget).mock.lastCall?.[0];
        expect(pastedWidget).toBeDefined();
        expect(pastedWidget!.props.widgetProperties.autoOpenOptionsOnCreate).toBeUndefined();
    });

    it('should not add a widget when add-widget dialog is canceled', () => {
        vi.spyOn(component as unknown as {
            addWidgetToGrid: () => void;
        }, 'addWidgetToGrid');

        (component as unknown as {
            openAddWidgetDialog: (x: number, y: number) => void;
        }).openAddWidgetDialog(1, 1);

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

    it('should render empty dashboard static state with customize action and help action', () => {
        mockDashboardService.isDashboardStatic.set(true);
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
        mockDashboardService.isDashboardStatic.set(false);
        gridMock.grid.getGridItems.mockReturnValue([]);

        fixture.detectChanges();

        const root = fixture.nativeElement as HTMLElement;
        const guidance = root.textContent ?? '';
        const customizeButton = root.querySelector('.empty-state-button');

        expect(guidance).toContain('Long press/click and hold anywhere');
        expect(customizeButton).toBeFalsy();
    });

    it('should navigate dashboards on empty-state swipe gestures in static mode', () => {
        mockDashboardService.isDashboardStatic.set(true);
        gridMock.grid.getGridItems.mockReturnValue([]);

        fixture.detectChanges();

        const overlay = fixture.nativeElement.querySelector('.dashboard-empty-state-container') as HTMLElement;
        overlay.dispatchEvent(new CustomEvent('swipeup', { bubbles: true }));
        overlay.dispatchEvent(new CustomEvent('swipedown', { bubbles: true }));

        expect(mockDashboardService.navigateToPreviousDashboard).toHaveBeenCalled();
        expect(mockDashboardService.navigateToNextDashboard).toHaveBeenCalled();
    });

    it('should open add widget flow on empty-state press in edit mode', () => {
        mockDashboardService.isDashboardStatic.set(false);
        gridMock.grid.getGridItems.mockReturnValue([]);

        const openAddWidgetDialogSpy = vi.spyOn(component as unknown as {
            openAddWidgetDialog: (x: number, y: number) => void;
        }, 'openAddWidgetDialog').mockImplementation(() => undefined);

        fixture.detectChanges();

        const overlay = fixture.nativeElement.querySelector('.dashboard-empty-state-container') as HTMLElement;
        overlay.dispatchEvent(new CustomEvent('press', { detail: { x: 120, y: 240 }, bubbles: true }));

        expect(openAddWidgetDialogSpy).toHaveBeenCalledWith(1, 1);
    });

    it('should ignore empty-state press in static mode', () => {
        mockDashboardService.isDashboardStatic.set(true);
        gridMock.grid.getGridItems.mockReturnValue([]);

        const openAddWidgetDialogSpy = vi.spyOn(component as unknown as {
            openAddWidgetDialog: (x: number, y: number) => void;
        }, 'openAddWidgetDialog').mockImplementation(() => undefined);

        fixture.detectChanges();

        const overlay = fixture.nativeElement.querySelector('.dashboard-empty-state-container') as HTMLElement;
        overlay.dispatchEvent(new CustomEvent('press', { detail: { x: 12, y: 24 }, bubbles: true }));

        expect(openAddWidgetDialogSpy).not.toHaveBeenCalled();
    });

    it('should end the drag on pointer release, as gridstack sends no dragstop for a drop in another grid', async () => {
        const uiEvents = TestBed.inject(uiEventService);
        (component as unknown as { onInteractionStart: () => void }).onInteractionStart();
        expect(uiEvents.isDragging()).toBe(true);

        document.dispatchEvent(new Event('mouseup'));

        await vi.waitFor(() => expect(uiEvents.isDragging()).toBe(false));
    });

    it('should remove datasets of a deleted group and its children', () => {
        const lifecycle = TestBed.inject(WidgetDatasetOrchestratorService) as unknown as { removeOwnedDatasetsForNodes: Mock };
        const groupItem = {
            gridstackNode: {
                id: 'group-1',
                subGridOpts: { children: [{ id: 'child-chart' }, { id: 'child-wind' }] }
            }
        };

        privateApi.deleteWidget(groupItem);

        expect(gridMock.grid.removeWidget).toHaveBeenCalledWith(groupItem);
        expect(lifecycle.removeOwnedDatasetsForNodes).toHaveBeenCalledWith([
            { id: 'group-1', subGridOpts: { children: [{ id: 'child-chart' }, { id: 'child-wind' }] } }
        ], [], true);
    });

    it('should read deleted group children from its live sub-grid', () => {
        const lifecycle = TestBed.inject(WidgetDatasetOrchestratorService) as unknown as { removeOwnedDatasetsForNodes: Mock };
        const groupItem = {
            gridstackNode: {
                id: 'group-1',
                subGridOpts: { children: [] },
                subGrid: { save: vi.fn().mockReturnValue([{ id: 'moved-in-chart' }]) }
            }
        };

        privateApi.deleteWidget(groupItem);

        expect(groupItem.gridstackNode.subGrid.save).toHaveBeenCalledWith(false, false);
        expect(lifecycle.removeOwnedDatasetsForNodes).toHaveBeenCalledWith([
            { id: 'group-1', subGridOpts: { children: [{ id: 'moved-in-chart' }] } }
        ], [], true);
    });

    it('should pass the widgets of the other dashboards as still in use when deleting', () => {
        const lifecycle = TestBed.inject(WidgetDatasetOrchestratorService) as unknown as { removeOwnedDatasetsForNodes: Mock };
        const otherWidgets = [{ id: 'group-copy', subGridOpts: { children: [{ id: 'child-chart' }] } }];
        mockDashboardService.dashboards.set([
            { id: 'd-0', configuration: [] },
            { id: 'd-1', configuration: otherWidgets }
        ]);
        const groupItem = { gridstackNode: { id: 'group-1', subGridOpts: { children: [{ id: 'child-chart' }] } } };

        privateApi.deleteWidget(groupItem);

        expect(lifecycle.removeOwnedDatasetsForNodes).toHaveBeenCalledWith([
            { id: 'group-1', subGridOpts: { children: [{ id: 'child-chart' }] } }
        ], otherWidgets, true);
    });
});
