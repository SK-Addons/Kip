import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SettingsComponent } from './settings.component';
import { Router } from '@angular/router';
import { AuthenticationService } from '../../../core/session/authentication.service';
import { DashboardService } from '../../../core/dashboard/dashboard.service';
import { ensureTestIconsReady } from '../../../../test-helpers/icon-test-utils';

describe('SettingsComponent', () => {
  let component: SettingsComponent;
  let fixture: ComponentFixture<SettingsComponent>;
  const canWrite = signal(true);
  const tile = (label: string) => [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('tile-large-icon [role=button]')]
    .find(button => button.textContent?.includes(label));

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SettingsComponent]
    })
    .compileComponents();

    canWrite.set(true);
    Object.defineProperty(TestBed.inject(AuthenticationService), 'canWrite', { value: canWrite });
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

    tile('Help')?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));

    expect(navigate.mock.calls).toEqual([[['/help']]]);
  });

  it('D16 offers Remote Control only while the session may change data', () => {
    expect(tile('Remote Control')).toBeDefined();

    canWrite.set(false);
    fixture.detectChanges();

    expect(tile('Remote Control')).toBeUndefined();
    expect(tile('Data Inspector')).toBeDefined();
  });

  it('goes back to the active dashboard when it is closed', () => {
    const navigateToActive = vi.spyOn(TestBed.inject(DashboardService), 'navigateToActive').mockReturnValue();

    fixture.nativeElement.querySelector('.dialog-close-icon').click();

    expect(navigateToActive).toHaveBeenCalledTimes(1);
  });
});
