import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppService } from '../../services/app-service';
import { DashboardService } from '../../services/dashboard.service';
import { uiEventService } from '../../services/uiEvent.service';
import { GroupWidgetComponent } from './group-widget.component';

describe('GroupWidgetComponent', () => {
  let component: GroupWidgetComponent;
  let fixture: ComponentFixture<GroupWidgetComponent>;
  const isDragging = signal(false);
  const bottomSheet = { open: vi.fn(() => ({ afterDismissed: () => of(undefined) })) };

  beforeEach(async () => {
    isDragging.set(false);
    bottomSheet.open.mockClear();
    await TestBed.configureTestingModule({
      imports: [GroupWidgetComponent],
      providers: [
        { provide: DashboardService, useValue: { isDashboardStatic: signal(false) } },
        { provide: uiEventService, useValue: { isDragging } },
        { provide: AppService, useValue: { cssThemeColorRoles$: of({ blue: 'blue', blueDim: 'dim blue' }) } }
      ]
    })
    .overrideProvider(MatBottomSheet, { useValue: bottomSheet })
    .compileComponents();

    fixture = TestBed.createComponent(GroupWidgetComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('widgetProperties', {
      uuid: 'group-widget-test',
      type: 'group-widget',
      config: { displayName: 'Batteries', color: 'blue' }
    });
    fixture.detectChanges();
  });

  it('shows the title in the dim shade of the group colour', () => {
    const { titleColor } = component as unknown as { titleColor: () => string };

    expect(titleColor()).toBe('dim blue');
  });

  it('cancels the pending move when its menu opens', () => {
    const item = document.createElement('div');
    item.className = 'grid-stack-item';
    const prepareDragDrop = vi.fn();
    Object.assign(item, { gridstackNode: { grid: { prepareDragDrop } } });
    item.appendChild(fixture.nativeElement);

    component.openBottomSheet(new Event('press'));

    expect(prepareDragDrop).toHaveBeenCalledExactlyOnceWith(item, true);
    expect(bottomSheet.open).toHaveBeenCalledTimes(1);
  });

  it('does not open its menu during a drag', () => {
    isDragging.set(true);

    component.openBottomSheet(new Event('press'));

    expect(bottomSheet.open).not.toHaveBeenCalled();
  });
});
