import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WidgetTutorialComponent } from './widget-tutorial.component';
import { ConfigService } from '../../core/config/config.service';
import { ToastService } from '../../core/ui/toast.service';
import { DashboardService } from '../../core/dashboard/dashboard.service';

describe('WidgetTutorialComponent', () => {
  let component: WidgetTutorialComponent;
  let fixture: ComponentFixture<WidgetTutorialComponent>;
  const config = { loadDemo: vi.fn() };
  const toast = { completed: vi.fn() };

  beforeEach(async () => {
    config.loadDemo.mockReset().mockResolvedValue(true);
    toast.completed.mockReset();
    await TestBed.configureTestingModule({
      imports: [WidgetTutorialComponent],
      providers: [
        { provide: ConfigService, useValue: config },
        { provide: ToastService, useValue: toast },
        { provide: DashboardService, useValue: { isEditMode: () => false } }
      ]
    })
      .compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(WidgetTutorialComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should be created', () => {
    expect(component).toBeTruthy();
  });

  it('confirms the demo once it is loaded', async () => {
    await component.loadDemoConfig();

    expect(toast.completed).toHaveBeenCalledWith('Demo loaded.');
  });

  it('confirms nothing when the demo is refused: the configuration service tells why', async () => {
    config.loadDemo.mockResolvedValueOnce(false);

    await component.loadDemoConfig();

    expect(toast.completed).not.toHaveBeenCalled();
  });
});
