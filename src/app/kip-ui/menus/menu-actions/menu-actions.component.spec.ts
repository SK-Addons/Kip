import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Router } from '@angular/router';
import { AppService } from '../../../core/services/app-service';
import { DashboardService } from '../../../core/services/dashboard.service';
import { ConfigService } from '../../../core/config/config.service';
import { SidebarsService } from '../../../core/services/sidebars.service';
import { ScreenService } from '../../../core/services/screen.service';
import { MenuActionsComponent } from './menu-actions.component';
import { loadDashboards } from '../../../../test-helpers/config.test-helper';

describe('MenuActionsComponent', () => {
  let component: MenuActionsComponent;
  let fixture: ComponentFixture<MenuActionsComponent>;

  const button = (icon: string) => Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button'))
    .find(candidate => candidate.textContent?.trim() === icon)!;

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

  it('names each icon button for screen readers', () => {
    const buttons = Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button'));

    expect(buttons.length).toBeGreaterThan(0);
    expect(buttons.filter(candidate => !candidate.getAttribute('aria-label'))).toEqual([]);
  });

  it('puts the active dashboard in the middle of the list', () => {
    const dashboard = TestBed.inject(DashboardService);
    loadDashboards(Array.from({ length: 10 }, (_, i) => ({ id: `${i}`, name: `Dashboard ${i}`, configuration: [] })));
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

  it.each<[string, () => unknown, () => void]>([
    ['fullscreen', () => vi.spyOn(TestBed.inject(ScreenService), 'toggleFullScreen').mockImplementation(() => undefined), () => TestBed.inject(ScreenService).fullscreenSupported.set(true)],
    ['mode_night', () => vi.spyOn(TestBed.inject(AppService), 'toggleNightMode').mockImplementation(() => undefined), () => TestBed.inject(ConfigService).setSettings({ autoNightMode: false })]
  ])('asks for its action with the %s button, and closes the side bar', (icon, spyOnAction, arrange) => {
    const action = spyOnAction();
    const sidebars = TestBed.inject(SidebarsService);
    sidebars.actionsOpen.set(true);
    arrange();
    fixture.detectChanges();

    button(icon).click();

    expect(action).toHaveBeenCalledTimes(1);
    expect(sidebars.actionsOpen()).toBe(false);
  });

  it('can unlock a dashboard only while one is shown', async () => {
    const dashboard = TestBed.inject(DashboardService);
    expect(button('lock_open').disabled).toBe(true);

    await TestBed.inject(Router).navigateByUrl('/');
    fixture.detectChanges();
    button('lock_open').click();

    expect(dashboard.isEditMode()).toBe(true);
  });
});
