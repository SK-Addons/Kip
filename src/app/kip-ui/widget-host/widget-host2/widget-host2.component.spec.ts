import type { Mock } from "vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Component, input, signal } from '@angular/core';
import { By } from '@angular/platform-browser';
import { of } from 'rxjs';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { WidgetHost2Component } from './widget-host2.component';
import { WidgetRuntimeDirective } from '../../../core/directives/widget-runtime.directive';
import { WidgetDataDirective } from '../../../core/directives/widget-data.directive';
import type { IWidgetStaleness } from '../../../core/utils/widget-staleness-tracker.util';
import { StaleGroup } from '../../../widget-kit/stale/stale-group';
import { DialogService } from '../../../core/services/dialog.service';
import { Dashboard, DashboardService } from '../../../core/services/dashboard.service';
import { WidgetService } from '../../../core/services/widget.service';
import { AppService } from '../../../core/services/app-service';
import { DashboardHistorySeriesSyncService } from '../../../core/services/dashboard-history-series-sync.service';
import { DragStateService } from '../../../core/services/drag-state.service';
import { SettingsService } from '../../../core/services/settings.service';
import { UnitsService } from '../../../core/services/units.service';
import { KipSeriesApiClientService } from '../../../core/services/kip-series-api-client.service';
import { IWidget } from '../../../core/interfaces/widgets-interface';
import type { NgGridStackWidget } from 'gridstack/dist/angular';

@Component({
    selector: 'test-host2-child',
    template: ''
})
class TestHost2ChildComponent {
    public id = input<string>();
    public type = input<string>();
    public theme = input<unknown>();
    public static readonly DEFAULT_CONFIG = {};
}

function createPointerUpTouchEvent(init: PointerEventInit): PointerEvent {
    if (typeof PointerEvent !== 'undefined') {
        return new PointerEvent('pointerup', { bubbles: true, cancelable: true, ...init });
    }

    const event = new Event('pointerup', { bubbles: true, cancelable: true }) as PointerEvent;
    Object.defineProperty(event, 'pointerId', { value: init.pointerId ?? 1 });
    Object.defineProperty(event, 'pointerType', { value: init.pointerType ?? 'touch' });
    Object.defineProperty(event, 'clientX', { value: init.clientX ?? 0 });
    Object.defineProperty(event, 'clientY', { value: init.clientY ?? 0 });
    Object.defineProperty(event, 'isPrimary', { value: init.isPrimary ?? true });
    return event;
}

class DashboardServiceStub {
    public readonly isEditMode = signal<boolean>(false);
    public readonly layoutEditCanceled = signal<number>(0);
    public readonly dashboards = signal<Dashboard[]>([]);
    public readonly activeDashboard = signal(0);
    public deleteWidget = vi.fn();
    public duplicateWidget = vi.fn();
    public copyWidget = vi.fn();
    public cutWidget = vi.fn();
}

describe('WidgetHost2Component', () => {
    let fixture: ComponentFixture<WidgetHost2Component>;
    let component: WidgetHost2Component;
    let dashboard: DashboardServiceStub;
    let dialogServiceMock: {
        openWidgetOptions: Mock;
        openWidgetHistoryDialog: Mock;
    };
    let historySyncMock: {
        resolveSeriesForWidget: Mock;
    };
    let kipSeriesMock: {
        getSeriesDefinitions: Mock;
    };
    let bottomSheetMock: {
        open: Mock;
    };
    let widgetServiceMock: {
        getComponentType: Mock;
    };
    let testWidget: IWidget;

    beforeEach(async () => {
        dashboard = new DashboardServiceStub();
        dialogServiceMock = {
            openWidgetOptions: vi.fn().mockReturnValue({ afterClosed: () => of(null) }),
            openWidgetHistoryDialog: vi.fn().mockReturnValue({ afterClosed: () => of(null) })
        };
        historySyncMock = {
            resolveSeriesForWidget: vi.fn().mockReturnValue([
                {
                    seriesId: 'widget-1:auto:navigation-speedthroughwater:default',
                    datasetUuid: 'widget-1:navigation-speedthroughwater:default',
                    ownerWidgetUuid: 'widget-1',
                    ownerWidgetSelector: 'widget-numeric',
                    path: 'navigation.speedThroughWater',
                    source: 'default',
                    timeScale: 'minute',
                    period: 10,
                    sampleTime: 1000,
                    enabled: true
                }
            ])
        };
        kipSeriesMock = {
            getSeriesDefinitions: vi.fn().mockResolvedValue([])
        };
        widgetServiceMock = {
            getComponentType: vi.fn().mockReturnValue(undefined)
        };

        await TestBed.configureTestingModule({
            imports: [WidgetHost2Component],
            providers: [
                { provide: DashboardService, useValue: dashboard },
                { provide: DialogService, useValue: dialogServiceMock },
                {
                    provide: SettingsService,
                    useValue: {
                        getWidgetHistoryDisabled: () => false
                    }
                },
                {
                    provide: UnitsService,
                    useValue: {
                        convertToUnit: (_unit: string, value: number) => value
                    }
                },
                {
                    provide: MatBottomSheet,
                    useValue: (bottomSheetMock = {
                        open: vi.fn().mockReturnValue({ afterDismissed: () => of(null) })
                    })
                },
                {
                    provide: WidgetService,
                    useValue: widgetServiceMock
                },
                {
                    provide: AppService,
                    useValue: {
                        cssThemeColorRoles$: of({})
                    }
                },
                {
                    provide: DragStateService,
                    useValue: {
                        isDragging: signal(false)
                    }
                },
                { provide: DashboardHistorySeriesSyncService, useValue: historySyncMock },
                { provide: KipSeriesApiClientService, useValue: kipSeriesMock }
            ]
        }).compileComponents();

        fixture = TestBed.createComponent(WidgetHost2Component);
        component = fixture.componentInstance;
        testWidget = {
            uuid: 'widget-1',
            type: 'widget-numeric',
            config: {
                displayName: 'STW',
                timeScale: 'minute',
                period: 10,
                paths: {
                    numericPath: {
                        description: 'Speed Through Water',
                        path: 'navigation.speedThroughWater',
                        source: 'default',
                        pathType: 'number',
                        isPathConfigurable: true,
                        sampleTime: 1000
                    }
                }
            }
        } as unknown as IWidget;
        fixture.componentRef.setInput('widgetProperties', testWidget);
    });

    it('makes the widget inert in edit mode only, and never the card that takes the edit gestures', async () => {
        widgetServiceMock.getComponentType.mockResolvedValue(TestHost2ChildComponent);
        fixture.detectChanges();
        const card: HTMLElement = fixture.nativeElement.querySelector('.widget-card');
        await vi.waitFor(() => expect(card.querySelector('test-host2-child')).not.toBeNull());
        const content = card.querySelector('test-host2-child')?.parentElement as HTMLElement;
        expect(content.inert).toBe(false);

        dashboard.isEditMode.set(true);
        fixture.detectChanges();
        expect(content.inert).toBe(true);
        expect(card.inert).not.toBe(true);

        dashboard.isEditMode.set(false);
        fixture.detectChanges();
        expect(content.inert).toBe(false);
    });

    describe('a finger on a control of the widget', () => {
        /** The browser makes a click from the touchend, unless it is canceled. */
        const givesClick = (heldFor = 50): boolean => {
            const control = fixture.nativeElement.querySelector('.widget-content');
            const pointer = { bubbles: true, cancelable: true, isPrimary: true, pointerId: 1, pointerType: 'touch' };
            control.dispatchEvent(new PointerEvent('pointerdown', pointer));
            vi.advanceTimersByTime(heldFor);
            control.dispatchEvent(new PointerEvent('pointerup', pointer));
            const touchend = new Event('touchend', { bubbles: true, cancelable: true });
            control.dispatchEvent(touchend);
            vi.advanceTimersByTime(80);
            return !touchend.defaultPrevented;
        };

        beforeEach(() => vi.useFakeTimers());
        afterEach(() => vi.useRealTimers());

        it('operates it each time while the dashboard is locked, also with quick taps and a long press', () => {
            fixture.detectChanges();

            expect([givesClick(), givesClick(), givesClick()]).toEqual([true, true, true]);
            expect(givesClick(1500)).toBe(true);
        });

        it('opens the options or the menu in edit mode, without a click on what they open', () => {
            dashboard.isEditMode.set(true);
            fixture.detectChanges();

            expect([givesClick(), givesClick()]).toEqual([true, false]);
            expect(dialogServiceMock.openWidgetOptions).toHaveBeenCalledTimes(1);

            vi.advanceTimersByTime(1000);
            expect(givesClick(1500)).toBe(false);
            expect(bottomSheetMock.open).toHaveBeenCalledTimes(1);
        });
    });

    it('opens the options and the widget menu from gestures on the card in edit mode', () => {
        dashboard.isEditMode.set(true);
        fixture.detectChanges();
        const card = fixture.debugElement.query(By.css('.widget-card'));

        card.triggerEventHandler('doubletap');
        card.triggerEventHandler('press');

        expect(dialogServiceMock.openWidgetOptions).toHaveBeenCalledTimes(1);
        expect(bottomSheetMock.open).toHaveBeenCalledTimes(1);
    });

    it('opens history dialog from context menu when dashboard is locked', async () => {
        dashboard.isEditMode.set(false);
        const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });

        component.openWidgetHistoryDialog(event);
        await Promise.resolve();

        expect(historySyncMock.resolveSeriesForWidget).toHaveBeenCalledWith(testWidget);
        expect(dialogServiceMock.openWidgetHistoryDialog).toHaveBeenCalledTimes(1);
        expect(dialogServiceMock.openWidgetHistoryDialog).toHaveBeenCalledWith(expect.objectContaining({
            title: 'STW',
            widget: testWidget
        }));
    });

    it('does not open history dialog from context menu when dashboard is unlocked', async () => {
        dashboard.isEditMode.set(true);
        const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });

        component.openWidgetHistoryDialog(event);
        await Promise.resolve();

        expect(historySyncMock.resolveSeriesForWidget).not.toHaveBeenCalled();
        expect(dialogServiceMock.openWidgetHistoryDialog).not.toHaveBeenCalled();
    });

    it('closes the history dialog when edit mode started while it was loading', async () => {
        const close = vi.fn();
        dialogServiceMock.openWidgetHistoryDialog.mockImplementation(async () => {
            dashboard.isEditMode.set(true);
            return { afterClosed: () => of(null), close };
        });

        component.openWidgetHistoryDialog(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));

        await vi.waitFor(() => expect(close).toHaveBeenCalledTimes(1));
    });

    it('ignores options dialog open request when dashboard is locked', () => {
        dashboard.isEditMode.set(false);

        component.openOptions();

        expect(dialogServiceMock.openWidgetOptions).not.toHaveBeenCalled();
    });

    it('opens history dialog from explicit two-finger tap when dashboard is locked', async () => {
        dashboard.isEditMode.set(false);

        component.onHistoryTwoFingerTap(createPointerUpTouchEvent({
            pointerId: 10,
            pointerType: 'touch',
            clientX: 20,
            clientY: 20,
            isPrimary: true
        }));
        await Promise.resolve();

        expect(historySyncMock.resolveSeriesForWidget).toHaveBeenCalledWith(testWidget);
        expect(dialogServiceMock.openWidgetHistoryDialog).toHaveBeenCalledTimes(1);
    });

    it('does not open history dialog when widget has no numeric paths', async () => {
        dashboard.isEditMode.set(false);
        testWidget.config.paths = {
            textPath: {
                description: 'State',
                path: 'navigation.state',
                source: null,
                pathType: 'string',
                isPathConfigurable: true,
                sampleTime: 1000
            }
        };

        component.openWidgetHistoryDialog(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
        await Promise.resolve();

        expect(dialogServiceMock.openWidgetHistoryDialog).not.toHaveBeenCalled();
    });

    it('does not open history dialog when supportAutomaticHistoricalSeries is false', async () => {
        dashboard.isEditMode.set(false);
        testWidget.config.supportAutomaticHistoricalSeries = false;

        component.openWidgetHistoryDialog(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
        await Promise.resolve();

        expect(dialogServiceMock.openWidgetHistoryDialog).not.toHaveBeenCalled();
    });

    it('does not open history dialog when resolved series is inactive', async () => {
        dashboard.isEditMode.set(false);
        historySyncMock.resolveSeriesForWidget.mockReturnValue([
            {
                seriesId: 'widget-1:auto:navigation-speedthroughwater:default',
                datasetUuid: 'widget-1:navigation-speedthroughwater:default',
                ownerWidgetUuid: 'widget-1',
                ownerWidgetSelector: 'widget-numeric',
                path: 'navigation.speedThroughWater',
                source: 'default',
                sampleTime: 1000,
                enabled: false
            }
        ]);

        component.openWidgetHistoryDialog(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
        await Promise.resolve();

        expect(dialogServiceMock.openWidgetHistoryDialog).not.toHaveBeenCalled();
    });

    it('opens history dialog for widget-bms using effective plugin-expanded series', async () => {
        dashboard.isEditMode.set(false);
        testWidget.type = 'widget-bms';
        testWidget.config = {
            displayName: 'BMS',
        };

        historySyncMock.resolveSeriesForWidget.mockReturnValue([
            {
                seriesId: 'widget-1:bms-template',
                datasetUuid: 'widget-1:bms-template',
                ownerWidgetUuid: 'widget-1',
                ownerWidgetSelector: 'widget-bms',
                path: 'self.electrical.batteries.*',
                expansionMode: 'bms-battery-tree',
                enabled: true
            }
        ]);

        kipSeriesMock.getSeriesDefinitions.mockResolvedValue([
            {
                seriesId: 'widget-1:bms:bank-1:stateOfCharge:default',
                datasetUuid: 'widget-1:bms:bank-1:stateOfCharge:default',
                ownerWidgetUuid: 'widget-1',
                ownerWidgetSelector: 'widget-bms',
                path: 'electrical.batteries.bank-1.stateOfCharge',
                enabled: true
            }
        ]);

        component.openWidgetHistoryDialog(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
        await Promise.resolve();
        await Promise.resolve();

        expect(dialogServiceMock.openWidgetHistoryDialog).toHaveBeenCalledTimes(1);
    });

    it('opens history dialog for widget-solar-charger using effective plugin-expanded series', async () => {
        dashboard.isEditMode.set(false);
        testWidget.type = 'widget-solar-charger';
        testWidget.config = {
            displayName: 'Solar Charger',
            solarCharger: {
                trackedDevices: [],
                optionsById: {}
            }
        } as IWidget['config'];

        historySyncMock.resolveSeriesForWidget.mockReturnValue([
            {
                seriesId: 'widget-1:solar-template',
                datasetUuid: 'widget-1:solar-template',
                ownerWidgetUuid: 'widget-1',
                ownerWidgetSelector: 'widget-solar-charger',
                path: 'self.electrical.solar.*',
                expansionMode: 'solar-tree',
                enabled: true
            }
        ]);

        kipSeriesMock.getSeriesDefinitions.mockResolvedValue([
            {
                seriesId: 'widget-1:solar:charger-1:current:default',
                datasetUuid: 'widget-1:solar:charger-1:current:default',
                ownerWidgetUuid: 'widget-1',
                ownerWidgetSelector: 'widget-solar-charger',
                path: 'electrical.solar.charger-1.current',
                enabled: true
            }
        ]);

        component.openWidgetHistoryDialog(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
        await Promise.resolve();
        await Promise.resolve();

        expect(dialogServiceMock.openWidgetHistoryDialog).toHaveBeenCalledTimes(1);
    });

    it('suppresses bottom sheet opening while dragging', () => {
        dashboard.isEditMode.set(true);
        const drag = TestBed.inject(DragStateService);
        drag.isDragging.set(true);

        component.openMenu();

        expect(bottomSheetMock.open).not.toHaveBeenCalled();
    });

    it('auto-opens options once on init for brand-new widgets', async () => {
        dashboard.isEditMode.set(true);
        testWidget.autoOpenOptionsOnCreate = true;
        widgetServiceMock.getComponentType.mockResolvedValue(TestHost2ChildComponent);

        fixture.detectChanges();
        await vi.waitFor(() => {
            expect(dialogServiceMock.openWidgetOptions).toHaveBeenCalledTimes(1);
        });

        expect(testWidget.autoOpenOptionsOnCreate).toBeUndefined();
    });

    it('does not auto-open options on init when create flag is absent (duplicate/paste flows)', async () => {
        dashboard.isEditMode.set(true);

        fixture.detectChanges();
        await Promise.resolve();

        expect(dialogServiceMock.openWidgetOptions).not.toHaveBeenCalled();
    });

    it('keeps widget config unchanged when auto-open options dialog is canceled', async () => {
        dashboard.isEditMode.set(true);
        testWidget.autoOpenOptionsOnCreate = true;
        widgetServiceMock.getComponentType.mockResolvedValue(TestHost2ChildComponent);
        const configSnapshot = JSON.parse(JSON.stringify(testWidget.config));

        dialogServiceMock.openWidgetOptions.mockReturnValue({ afterClosed: () => of(null) });

        fixture.detectChanges();
        await vi.waitFor(() => {
            expect(dialogServiceMock.openWidgetOptions).toHaveBeenCalledTimes(1);
        });

        expect(testWidget.config).toEqual(configSnapshot);
    });

    it.each([
        ['on the dashboard', (saved: NgGridStackWidget) => [saved]],
        ['in a group', (saved: NgGridStackWidget) => [{ id: 'group-1', subGridOpts: { children: [saved] } }]]
    ])('restores the saved config when layout editing is canceled, for a widget %s', async (_where, wrap) => {
        const savedConfig = { displayName: 'Saved name' };
        dashboard.dashboards.set([{
            id: 'd-0',
            configuration: wrap({ id: 'widget-1', props: { widgetProperties: { uuid: 'widget-1', type: 'widget-numeric', config: savedConfig } } })
        }]);
        widgetServiceMock.getComponentType.mockResolvedValue(TestHost2ChildComponent);
        fixture.detectChanges();
        const runtime = fixture.debugElement.injector.get(WidgetRuntimeDirective);
        await vi.waitFor(() => expect(runtime.options()?.displayName).toBe('STW'));

        runtime.setRuntimeConfig({ displayName: 'Unsaved edit' });
        dashboard.layoutEditCanceled.set(1);
        fixture.detectChanges();

        expect(runtime.options()?.displayName).toBe('Saved name');
    });

    it('sets the unit symbol colour from the widget colour, and follows a change', () => {
        const runtime = fixture.debugElement.injector.get(WidgetRuntimeDirective);
        const unitColor = () => (fixture.nativeElement.querySelector('.widget-card') as HTMLElement).style.getPropertyValue('--kip-unit-color');

        runtime.setRuntimeConfig({ color: 'blue' });
        fixture.detectChanges();
        expect(unitColor()).toBe('var(--kip-blue-dim-color)');

        runtime.setRuntimeConfig({ color: 'orange' });
        fixture.detectChanges();
        expect(unitColor()).toBe('var(--kip-orange-dim-color)');

        runtime.setRuntimeConfig({});
        fixture.detectChanges();
        expect(unitColor()).toBe('');
    });

    it('greys the widget and marks its card while all its data is stale, and takes the marker from its readings', () => {
        const staleness = signal<IWidgetStaleness>({ level: 'partial', lastUpdate: null });
        // The level comes from the paths the widget uses; set it directly here.
        Object.defineProperty(fixture.debugElement.injector.get(WidgetDataDirective), 'staleness', { value: staleness });
        const card = () => fixture.nativeElement.querySelector('.widget-card') as HTMLElement;
        const group = () => fixture.debugElement.injector.get(StaleGroup);
        const content = () => fixture.nativeElement.querySelector('.widget-content') as HTMLElement;
        const message = () => card().querySelector(':scope > widget-stale-overlay .stale-message');

        fixture.detectChanges();
        expect(group().marked()).toBe(false);
        expect(content().classList.contains('kip-stale')).toBe(false);
        expect(message()).toBeNull();

        staleness.set({ level: 'all', lastUpdate: null });
        fixture.detectChanges();
        expect(group().marked()).toBe(true);
        expect(content().classList.contains('kip-stale')).toBe(true);
        expect(message()?.textContent?.trim()).toBe('No data');
        expect(content().querySelector('widget-stale-overlay')).toBeNull();

        staleness.set({ level: 'none', lastUpdate: null });
        fixture.detectChanges();
        expect(group().marked()).toBe(false);
        expect(message()).toBeNull();
    });
});
