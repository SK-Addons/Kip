import { DragStateService } from '../../../core/dashboard/drag-state.service';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { signal } from '@angular/core';
import { SplitShellComponent } from './split-shell.component';
import { DashboardService, widgetOperation } from '../../../core/dashboard/dashboard.service';
import { BreakpointObserver } from '@angular/cdk/layout';
import { BehaviorSubject, of } from 'rxjs';
import { RemoteDashboardsService } from '../../../core/dashboard/remote-dashboards.service';
import { ConfigService } from '../../../core/config/config.service';
import { fakeConfigService } from '../../../../test-helpers/config.test-helper';

class MockDashboardService {
    private _dashboards = signal([{ id: '1', collapseSplitShell: false }]);
    dashboards(): {
        id: string;
        collapseSplitShell?: boolean;
    }[] { return this._dashboards(); }
    activeDashboard() { return 0; }
    isEditMode() { return false; }
    public widgetAction$ = new BehaviorSubject<widgetOperation>(null as unknown as widgetOperation).asObservable();
    public layoutEditSaved() { return 0; }
    public layoutEditCanceled() { return 0; }
    setCollapseSplitShell(collapsed: boolean): void {
        this._dashboards.update((dashboards) => dashboards.map((dashboard, index) => {
            if (index !== this.activeDashboard()) {
                return dashboard;
            }

            return {
                ...dashboard,
                collapseSplitShell: collapsed,
            };
        }));
    }
}

class MockBreakpointObserver {
    observe() { return of({ matches: false, breakpoints: {} }); }
}

// Avoid constructing the real RemoteDashboardsService (effects + HTTP)
class MockRemoteDashboardsService {
    // no-op constructor/effects
    setActiveDashboard(): Promise<unknown> { return Promise.resolve({}); }
    shareScreens(): Promise<unknown> { return Promise.resolve({}); }
}

describe('SplitShellComponent', () => {
    beforeEach(async () => {
        TestBed.overrideComponent(SplitShellComponent, {
            set: {
                template: '<div class="split-root"><div #panel></div></div>',
                imports: []
            }
        });

        await TestBed.configureTestingModule({
            imports: [SplitShellComponent],
            providers: [
                { provide: ConfigService, useValue: fakeConfigService({ splitShellSide: 'right', splitShellWidth: 0.3 }) },
                { provide: DashboardService, useClass: MockDashboardService },
                { provide: BreakpointObserver, useClass: MockBreakpointObserver },
                { provide: RemoteDashboardsService, useClass: MockRemoteDashboardsService }
            ]
        }).compileComponents();
    });

    it('should create and compute initial width without errors', () => {
        const fixture = TestBed.createComponent(SplitShellComponent);
        const comp = fixture.componentInstance;
        fixture.detectChanges();
        expect(comp).toBeTruthy();
        // panelWidth is derived from host width; ensure it computed to a non-negative number
        expect(typeof comp.panelWidth()).toBe('number');
        expect(comp.panelWidth()).toBeGreaterThanOrEqual(0);
    });

    it('should reflect collapse state from dashboard configuration', () => {
        const fixture = TestBed.createComponent(SplitShellComponent);
        const comp = fixture.componentInstance;
        const dashboard = TestBed.inject(DashboardService) as unknown as MockDashboardService;
        fixture.detectChanges();

        expect(comp.panelCollapsed()).toBe(false);

        dashboard.setCollapseSplitShell(true);
        expect(comp.panelCollapsed()).toBe(true);

        dashboard.setCollapseSplitShell(false);
        expect(comp.panelCollapsed()).toBe(false);
    });

    it('tells the app while the border of the panel is dragged: Escape then does not cancel the edit', () => {
        const fixture = TestBed.createComponent(SplitShellComponent);
        fixture.detectChanges();
        const comp = fixture.componentInstance;
        Object.assign(comp, { canResize: () => true });
        const isDragging = TestBed.inject(DragStateService).isDragging;

        comp.startResize({ clientX: 10, pointerId: 1, target: { setPointerCapture: () => undefined } } as unknown as PointerEvent);
        expect(isDragging()).toBe(true);
        window.dispatchEvent(new Event('pointerup'));
        expect(isDragging()).toBe(false);
    });
});
