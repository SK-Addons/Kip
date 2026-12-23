import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA } from '@angular/material/dialog';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WidgetsListComponent } from './widgets-list.component';
import { WidgetDescriptionWithPluginStatus, WidgetService } from '../../../core/dashboard/widget.service';

describe('WidgetsListComponent', () => {
  let component: WidgetsListComponent;
  let fixture: ComponentFixture<WidgetsListComponent>;
  const choose = vi.fn();

  beforeEach(async () => {
    choose.mockReset();
    await TestBed.configureTestingModule({
      imports: [WidgetsListComponent],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: { title: 'Add Widget', component: 'select-widget', payload: { choose } } },
        { provide: WidgetService, useValue: { getKipWidgetsWithStatus: vi.fn().mockResolvedValue([]) } }
      ]
    })
    .compileComponents();

    fixture = TestBed.createComponent(WidgetsListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  const select = (widget: Partial<WidgetDescriptionWithPluginStatus>) =>
    (component as unknown as { onSelectWidget: (w: Partial<WidgetDescriptionWithPluginStatus>) => void }).onSelectWidget(widget);

  it('should hand over the first widget chosen only', () => {
    select({ name: 'Text', selector: 'widget-text', isDependencyValid: true });
    select({ name: 'Label', selector: 'widget-label', isDependencyValid: true });

    expect(choose).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ name: 'Text', selector: 'widget-text' }));
  });

  it('should ignore a widget whose plugins are missing', () => {
    select({ name: 'Autopilot', selector: 'widget-autopilot', isDependencyValid: false });

    expect(choose).not.toHaveBeenCalled();
  });
});
