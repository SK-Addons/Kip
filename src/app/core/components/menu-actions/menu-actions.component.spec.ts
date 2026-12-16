import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DashboardService } from '../../services/dashboard.service';
import { MenuActionsComponent } from './menu-actions.component';

describe('MenuActionsComponent', () => {
  let component: MenuActionsComponent;
  let fixture: ComponentFixture<MenuActionsComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [MenuActionsComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(MenuActionsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('puts the active dashboard in the middle of the list', () => {
    const dashboard = TestBed.inject(DashboardService);
    dashboard.dashboards.set(Array.from({ length: 10 }, (_, i) => ({ id: `${i}`, name: `Dashboard ${i}`, configuration: [] })));
    dashboard.activeDashboard.set(6);
    fixture.detectChanges();
    const list = fixture.nativeElement.querySelector('.menu-item-container') as HTMLElement;
    const scrollTo = vi.fn();
    Object.defineProperties(list, { clientHeight: { value: 400 }, scrollTo: { value: scrollTo } });
    list.querySelectorAll('tile-large-icon').forEach((tile, i) =>
      Object.defineProperties(tile, { offsetTop: { value: i * 100 }, offsetHeight: { value: 100 } }));

    component.centerActiveTile();

    // The tile starts at 600 px in the list, with 150 px of the list above it.
    expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 450, behavior: 'instant' });
  });
});
