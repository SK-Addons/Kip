import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MatDialog } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { of } from 'rxjs';
import { WidgetLoginComponent } from './widget-login.component';
import { AuthenticationService } from '../../../core/services/authentication.service';
import { SettingsService } from '../../../core/services/settings.service';
import { ToastService } from '../../../core/services/toast.service';

describe('WidgetLoginComponent', () => {
  const router = { navigate: vi.fn().mockResolvedValue(true) };
  let closedWith: unknown;

  beforeEach(() => {
    router.navigate.mockClear();
    TestBed.configureTestingModule({
      imports: [WidgetLoginComponent],
      providers: [
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of(closedWith) }) } },
        { provide: Router, useValue: router },
        { provide: AuthenticationService, useValue: { login: vi.fn() } },
        { provide: ToastService, useValue: { show: vi.fn() } },
        { provide: SettingsService, useValue: { getConnectionConfig: () => ({ loginName: 'x', loginPassword: 'y' }), setConnectionConfig: vi.fn() } }
      ]
    });
  });

  it('opens the settings when the user cancels the sign in', () => {
    closedWith = false;
    TestBed.createComponent(WidgetLoginComponent).detectChanges();

    expect(router.navigate).toHaveBeenCalledWith(['/options']);
  });

  it('stays out of the way when the dialog closes because the user leaves the page', () => {
    closedWith = undefined;
    TestBed.createComponent(WidgetLoginComponent).detectChanges();

    expect(router.navigate).not.toHaveBeenCalled();
  });
});
