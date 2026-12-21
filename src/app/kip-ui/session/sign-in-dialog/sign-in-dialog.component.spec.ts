import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { SignInDialogComponent } from './sign-in-dialog.component';
import { AuthenticationService } from '../../../core/session/authentication.service';
import type { ISession } from '../../../core/interfaces/signalk-auth.interfaces';
import type { ISkHttpError } from '../../../core/interfaces/signalk-http.interfaces';
import { sessionOf } from '../../../../test-helpers/session.test-helper';

describe('SignInDialogComponent', () => {
  let fixture: ComponentFixture<SignInDialogComponent>;
  const session = signal<ISession>(sessionOf('signed-out'));
  const auth = {
    session,
    login: vi.fn<(user: string, password: string) => Promise<ISkHttpError | null>>(),
    consumeDeviceAccessEnded: vi.fn(() => false)
  };
  const dialogRef = { close: vi.fn() };

  const element = (): HTMLElement => fixture.nativeElement;
  /** Buttons are found by what they do (`data-action`), not by their label, so labels can change freely. */
  const action = (name: string): HTMLButtonElement | null => element().querySelector(`button[data-action="${name}"]`);
  const fill = (user: string, password: string): void => {
    for (const [name, value] of [['username', user], ['password', password]]) {
      const input = element().querySelector<HTMLInputElement>(`input[formcontrolname="${name}"]`);
      if (!input) throw new Error(`no ${name} field`);
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }
  };

  const open = (startup: boolean, kind: ISession['kind'] = 'signed-out', overrides: Partial<ISession> = {}): void => {
    session.set(sessionOf(kind, overrides));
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

  it.each([
    [true, true, true],
    [true, false, false],
    [false, true, false]
  ])('E6 at startup %s, device access just ended %s: the dialog says why it shows (%s)', (startup, ended, shown) => {
    auth.consumeDeviceAccessEnded.mockReturnValueOnce(ended);
    open(startup);

    expect(element().querySelector('.sign-in-notice') !== null).toBe(shown);
  });

  it('signs in with the user and password, then closes', async () => {
    open(false);
    auth.login.mockResolvedValue(null);
    fill('captain', 'secret');
    fixture.detectChanges();
    action('sign-in')?.click();
    await fixture.whenStable();

    expect(auth.login).toHaveBeenCalledWith('captain', 'secret');
    expect(dialogRef.close).toHaveBeenCalledWith('signed-in');
  });

  it('says so when the user or password is wrong, and stays open', async () => {
    open(false);
    auth.login.mockResolvedValue({ reason: 'unauthorized', statusCode: 401, message: 'Invalid' });
    fill('captain', 'wrong');
    fixture.detectChanges();
    action('sign-in')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(element().querySelector('[role="alert"]')?.textContent).toContain('Wrong user or password. Try again.');
    expect(element().querySelector('mat-error')).toBeNull();
    expect(dialogRef.close).not.toHaveBeenCalled();
  });

  it('E2 says the server cannot be reached when the sign-in gets no answer, and stays open', async () => {
    open(false);
    auth.login.mockResolvedValue({ reason: 'network', statusCode: 0, message: '' });
    fill('captain', 'secret');
    fixture.detectChanges();
    action('sign-in')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(element().querySelector('[role="alert"]')?.textContent).toContain('Cannot reach the Signal K server.');
    expect(dialogRef.close).not.toHaveBeenCalled();
  });

  it('C4 at startup, offers to continue without signing in on a server that lets anyone read', () => {
    open(true, 'anonymous');
    action('continue')?.click();
    expect(dialogRef.close).toHaveBeenCalledWith('continue');
  });

  it('D12 at startup, offers device access on a server without anonymous read that accepts requests', () => {
    open(true, 'signed-out');
    session.set(sessionOf('signed-out', { deviceAccessRequestsAllowed: true }));
    fixture.detectChanges();
    action('request-device')?.click();
    expect(dialogRef.close).toHaveBeenCalledWith('request-device');
  });

  it('C5 at startup, cannot be left without signing in', () => {
    open(true, 'signed-out');
    expect(action('continue')).toBeNull();
    expect(action('close')).toBeNull();
  });

  it('once KIP runs, closes with the close button and offers no continue', () => {
    open(false, 'anonymous');
    expect(action('close')).not.toBeNull();
    expect(action('continue')).toBeNull();
  });

  it('enables Sign in only once the user and the password are filled', () => {
    open(false);
    expect(action('sign-in')?.disabled).toBe(true);
    fill('captain', '');
    fixture.detectChanges();
    expect(action('sign-in')?.disabled).toBe(true);
    fill('captain', 'secret');
    fixture.detectChanges();
    expect(action('sign-in')?.disabled).toBe(false);
  });

  describe('on a server with SSO (M3)', () => {
    const sso = { enabled: true, autoLogin: false, loginUrl: '/signalk/v1/auth/oidc/login', providerName: 'SSO' };
    const userField = (): HTMLInputElement | null => element().querySelector('input[formcontrolname="username"]');

    it('D13 offers the provider first, and closes for SSO when chosen', () => {
      open(true, 'anonymous', { sso });
      expect(userField()).toBeNull();
      expect(action('continue')).not.toBeNull();
      action('sso')?.click();
      expect(dialogRef.close).toHaveBeenCalledWith('sso');
    });

    it('D12 on a server with SSO and without anonymous read, offers device access instead of continuing', () => {
      open(true, 'signed-out', { sso, deviceAccessRequestsAllowed: true });
      expect(action('continue')).toBeNull();
      action('request-device')?.click();
      expect(dialogRef.close).toHaveBeenCalledWith('request-device');
    });

    it('gives every button a name a screen reader can read, in both views', () => {
      const unnamed = (): HTMLButtonElement[] => [...element().querySelectorAll('button')]
        .filter(button => !(button.getAttribute('aria-label') ?? button.textContent ?? '').trim());
      open(false, 'anonymous', { sso });
      expect(unnamed()).toEqual([]);
      action('use-account')?.click();
      fixture.detectChanges();
      expect(unnamed()).toEqual([]);
    });

    it('U-D3 shows the form for a Signal K account', () => {
      open(false, 'anonymous', { sso });
      action('use-account')?.click();
      fixture.detectChanges();
      expect(userField()).not.toBeNull();
      expect(action('sign-in')).not.toBeNull();
    });
  });
});
