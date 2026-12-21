import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { SignInDialogComponent } from './sign-in-dialog.component';
import { AuthenticationService } from '../../../core/services/authentication.service';
import type { ISession } from '../../../core/interfaces/signalk-auth.interfaces';
import type { ISkHttpError } from '../../../core/interfaces/signalk-http.interfaces';
import { sessionOf } from '../../../../test-helpers/session.test-helper';

describe('SignInDialogComponent', () => {
  let fixture: ComponentFixture<SignInDialogComponent>;
  const session = signal<ISession>(sessionOf('signed-out'));
  const auth = { session, login: vi.fn<(user: string, password: string) => Promise<ISkHttpError | null>>() };
  const dialogRef = { close: vi.fn() };

  const element = (): HTMLElement => fixture.nativeElement;
  const buttonNamed = (label: string): HTMLButtonElement | undefined =>
    Array.from(element().querySelectorAll('button')).find(button => (button.getAttribute('aria-label') ?? button.textContent?.trim()) === label);
  const fill = (user: string, password: string): void => {
    for (const [name, value] of [['username', user], ['password', password]]) {
      const input = element().querySelector<HTMLInputElement>(`input[formcontrolname="${name}"]`);
      if (!input) throw new Error(`no ${name} field`);
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }
  };

  const open = (startup: boolean, kind: ISession['kind'] = 'signed-out'): void => {
    session.set(sessionOf(kind));
    auth.login.mockReset();
    dialogRef.close.mockClear();
    TestBed.configureTestingModule({
      imports: [SignInDialogComponent],
      providers: [
        { provide: AuthenticationService, useValue: auth },
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: MAT_DIALOG_DATA, useValue: { startup } }
      ]
    });
    fixture = TestBed.createComponent(SignInDialogComponent);
    fixture.detectChanges();
  };

  it('signs in with the user and password, then closes', async () => {
    open(false);
    auth.login.mockResolvedValue(null);
    fill('captain', 'secret');
    fixture.detectChanges();
    buttonNamed('Sign in')?.click();
    await fixture.whenStable();

    expect(auth.login).toHaveBeenCalledWith('captain', 'secret');
    expect(dialogRef.close).toHaveBeenCalledWith('signed-in');
  });

  it('says so when the user or password is wrong, and stays open', async () => {
    open(false);
    auth.login.mockResolvedValue({ reason: 'unauthorized', statusCode: 401, message: 'Invalid' });
    fill('captain', 'wrong');
    fixture.detectChanges();
    buttonNamed('Sign in')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(element().querySelector('[role="alert"]')?.textContent).toContain('Wrong user or password. Try again.');
    expect(element().querySelector('mat-error')).toBeNull();
    expect(dialogRef.close).not.toHaveBeenCalled();
  });

  it('C4 at startup, offers to continue without signing in on a server that lets anyone read', () => {
    open(true, 'anonymous');
    buttonNamed('Continue without signing in')?.click();
    expect(dialogRef.close).toHaveBeenCalledWith('continue');
  });

  it('D12 at startup, offers device access on a server without anonymous read that accepts requests', () => {
    open(true, 'signed-out');
    session.set(sessionOf('signed-out', { deviceAccessRequestsAllowed: true }));
    fixture.detectChanges();
    buttonNamed('Request device access')?.click();
    expect(dialogRef.close).toHaveBeenCalledWith('request-device');
  });

  it('C5 at startup, cannot be left without signing in', () => {
    open(true, 'signed-out');
    expect(buttonNamed('Continue without signing in')).toBeUndefined();
    expect(buttonNamed('Close')).toBeUndefined();
  });

  it('once KIP runs, closes with the close button and offers no continue', () => {
    open(false, 'anonymous');
    expect(buttonNamed('Close')).toBeDefined();
    expect(buttonNamed('Continue without signing in')).toBeUndefined();
  });

  it('enables Sign in only once the user and the password are filled', () => {
    open(false);
    expect(buttonNamed('Sign in')?.disabled).toBe(true);
    fill('captain', '');
    fixture.detectChanges();
    expect(buttonNamed('Sign in')?.disabled).toBe(true);
    fill('captain', 'secret');
    fixture.detectChanges();
    expect(buttonNamed('Sign in')?.disabled).toBe(false);
  });
});
