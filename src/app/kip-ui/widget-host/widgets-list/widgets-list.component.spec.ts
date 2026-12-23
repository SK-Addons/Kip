import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA } from '@angular/material/dialog';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WidgetsListComponent } from './widgets-list.component';
import { WidgetWithPluginStatus, WidgetService } from '../../../core/widget/widget.service';

const TEXT = {
  selector: 'widget-text', name: 'Text', description: 'Shows text', category: 'Core',
  icon: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><path d="M1 1h6" /></svg>',
  isDependencyValid: true, pluginsStatus: []
};

describe('WidgetsListComponent', () => {
  let component: WidgetsListComponent;
  let fixture: ComponentFixture<WidgetsListComponent>;
  const choose = vi.fn();

  beforeEach(async () => {
    choose.mockReset();
    await TestBed.configureTestingModule({
      imports: [WidgetsListComponent],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: { title: 'Add Widget', payload: { choose } } },
        { provide: WidgetService, useValue: { categories: ['Core'], getKipWidgetsWithStatus: vi.fn().mockResolvedValue([TEXT]) } }
      ]
    })
    .compileComponents();

    fixture = TestBed.createComponent(WidgetsListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  const select = (widget: Partial<WidgetWithPluginStatus>) =>
    (component as unknown as { onSelectWidget: (w: Partial<WidgetWithPluginStatus>) => void }).onSelectWidget(widget);

  it('should show each widget with the icon of its definition', async () => {
    await fixture.whenStable();
    fixture.detectChanges();

    const card = (fixture.nativeElement as HTMLElement).querySelector('widget-list-card');
    expect(card?.textContent).toContain('Text');
    expect(card?.querySelector('mat-icon path')?.getAttribute('d')).toBe('M1 1h6');
  });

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
