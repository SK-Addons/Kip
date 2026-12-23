import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SettingsComponent } from './settings.component';
import { Router } from '@angular/router';
import { DashboardService } from '../../../core/dashboard/dashboard.service';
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

  it.each(['Enter', ' '])('opens a page once with the %j key on its tile', key => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const help: HTMLElement = fixture.nativeElement.querySelectorAll('tile-large-icon [role=button]')[3];

    help.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));

    expect(navigate.mock.calls).toEqual([[['/help']]]);
  });

  it('goes back to the active dashboard when it is closed', () => {
    const navigateToActive = vi.spyOn(TestBed.inject(DashboardService), 'navigateToActive').mockReturnValue();

    fixture.nativeElement.querySelector('.dialog-close-icon').click();

    expect(navigateToActive).toHaveBeenCalledTimes(1);
  });
});
