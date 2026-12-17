import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { By } from '@angular/platform-browser';
import { Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GestureDirective } from '../../directives/gesture.directive';
import type { DialogDashboardPageEditorData } from '../../interfaces/dialog-data';
import { DashboardService } from '../../services/dashboard.service';
import { DialogService } from '../../services/dialog.service';
import { DashboardsEditorComponent } from './dashboards-editor.component';

describe('DashboardsManageComponent', () => {
  let component: DashboardsEditorComponent;
  let fixture: ComponentFixture<DashboardsEditorComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DashboardsEditorComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(DashboardsEditorComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('opens the options once for a double tap that comes twice, and again after they are closed', () => {
    const closed = new Subject<DialogDashboardPageEditorData | false>();
    const open = vi.spyOn(TestBed.inject(DialogService), 'openDashboardPageEditorDialog')
      .mockReturnValue({ afterClosed: () => closed } as unknown as ReturnType<DialogService['openDashboardPageEditorDialog']>);
    const dashboards = TestBed.inject(DashboardService).dashboards;
    dashboards.set([{ id: 'a', name: 'Sailing', icon: 'dashboard-dashboard', configuration: [], collapseSplitShell: false }]);
    fixture.detectChanges();
    const tile: HTMLElement = fixture.nativeElement.querySelector('.dashboard-item');
    const doubleTap = () => tile.dispatchEvent(new CustomEvent('doubletap'));

    doubleTap();
    doubleTap();
    expect(open).toHaveBeenCalledTimes(1);

    closed.next({ ...open.mock.calls[0][0], collapseSplitShell: true });
    expect(dashboards()[0].collapseSplitShell).toBe(true);

    doubleTap();
    expect(open).toHaveBeenCalledTimes(2);
  });

  it('opens the menu again on the first press after it was closed', () => {
    const dismissed = new Subject<string | undefined>();
    const open = vi.spyOn(fixture.debugElement.injector.get(MatBottomSheet), 'open')
      .mockReturnValue({ afterDismissed: () => dismissed } as unknown as ReturnType<MatBottomSheet['open']>);
    const tile = fixture.debugElement.query(By.directive(GestureDirective));
    const gestures = tile.injector.get(GestureDirective);

    tile.nativeElement.dispatchEvent(new CustomEvent('press'));
    document.dispatchEvent(new MouseEvent('mouseup'));
    fixture.detectChanges();
    expect(open).toHaveBeenCalledTimes(1);
    expect(gestures.disableGestures()).toBe(true);

    dismissed.next(undefined);
    fixture.detectChanges();
    expect(gestures.disableGestures()).toBe(false);
  });
});
