import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PageHeaderComponent } from './page-header.component';
import { DashboardService } from '../../../core/dashboard/dashboard.service';
import { ensureTestIconsReady } from '../../../../test-helpers/icon-test-utils';

describe('PageHeaderComponent', () => {
  let component: PageHeaderComponent;
  let fixture: ComponentFixture<PageHeaderComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PageHeaderComponent],
      providers: [provideRouter([])]
    })
    .compileComponents();

    ensureTestIconsReady();
    fixture = TestBed.createComponent(PageHeaderComponent);
    component = fixture.componentInstance;
    // Provide required inputs before first detectChanges
    fixture.componentRef.setInput('pageTitle', 'Test Header');
    fixture.componentRef.setInput('svgIconId', 'dashboard-dashboard');
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('goes back to the active dashboard when it is closed', () => {
    const navigateToActive = vi.spyOn(TestBed.inject(DashboardService), 'navigateToActive').mockReturnValue();

    [...fixture.nativeElement.querySelectorAll('button')].at(-1).click();

    expect(navigateToActive).toHaveBeenCalledTimes(1);
  });
});
