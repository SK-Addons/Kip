import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SettingsComponent } from './settings.component';
import { DashboardService } from '../../../core/services/dashboard.service';
import { ensureTestIconsReady } from '../../../../test-helpers/icon-test-utils';

describe('SettingsComponent', () => {
  let component: SettingsComponent;
  let fixture: ComponentFixture<SettingsComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SettingsComponent]
    })
    .compileComponents();

    ensureTestIconsReady();
    fixture = TestBed.createComponent(SettingsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('goes back to the active dashboard when it is closed', () => {
    const navigateToActive = vi.spyOn(TestBed.inject(DashboardService), 'navigateToActive').mockReturnValue();

    fixture.nativeElement.querySelector('.dialog-close-icon').click();

    expect(navigateToActive).toHaveBeenCalledTimes(1);
  });
});
