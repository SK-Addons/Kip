import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { Subject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { MAT_DIALOG_DATA, MatDialogRef, MatDialogState } from '@angular/material/dialog';
import { SignInDialogComponent } from './sign-in-dialog.component';
import { SignInCheckService, type TCheckedSignIn } from '../../../core/session/sign-in-check.service';
import { AuthenticationService } from '../../../core/session/authentication.service';
import type { ISession } from '../../../core/interfaces/signalk-auth.interfaces';
import type { ISkHttpError } from '../../../core/interfaces/signalk-http.interfaces';
import { sessionOf } from '../../../../test-helpers/session.test-helper';

describe('SignInDialogComponent', () => {
  let fixture: ComponentFixture<SignInDialogComponent>;
  const session = signal<ISession>(sessionOf('signed-out'));
  const auth = {
    session,
    login: vi.fn<(user: string, password: string) => Promise<ISkHttpError | null>>()
  };
  let state = MatDialogState.OPEN;
  const keys = new Subject<KeyboardEvent>();
  const outside = new Subject<MouseEvent>();
  const dialogRef = { close: vi.fn(), getState: () => state, disableClose: false, keydownEvents: () => keys, backdropClick: () => outside };
  const signInCheck = { signIn: vi.fn<(user: string, password: string, wanted: () => boolean) => Promise<TCheckedSignIn>>() };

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

  const open = (startup: boolean, kind: ISession['kind'] = 'signed-out', overrides: Partial<ISession> = {}, notice?: string): void => {
    session.set(sessionOf(kind, overrides));
    auth.login.mockReset();
    // Without anything to ask, it is the sign-in alone.
    signInCheck.signIn.mockReset().mockImplementation(async (user, password) => await auth.login(user, password) ?? 'signed-in');
    state = MatDialogState.OPEN;
    dialogRef.close.mockClear();
    TestBed.configureTestingModule({
      imports: [SignInDialogComponent],
      providers: [
        { provide: AuthenticationService, useValue: auth },
        { provide: SignInCheckService, useValue: signInCheck },
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: MAT_DIALOG_DATA, useValue: { startup, notice } }
      ]
    });
    fixture = TestBed.createComponent(SignInDialogComponent);
    fixture.detectChanges();
  };

  it.each([['Your session has ended.', true], [undefined, false]] as const)('says why it shows, when there is a reason (%s)', (notice, shown) => {
    open(true, 'signed-out', {}, notice);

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

  it.each([
    ['no answer', { reason: 'network', statusCode: 0, message: '' }, 'Cannot reach the Signal K server.'],
    ['a proxy without an answer from the server', { reason: 'server', statusCode: 502, message: 'Http failure response: 502 Bad Gateway' }, 'Cannot reach the Signal K server.'],
    ['a proxy that waited too long', { reason: 'server', statusCode: 504, message: 'Http failure response: 504 Gateway Timeout' }, 'Cannot reach the Signal K server.'],
    ['a server in trouble', { reason: 'server', statusCode: 500, message: 'Http failure response: 500' }, 'The Signal K server has a problem'],
    ['a refusal the server explains', { reason: 'server', statusCode: 429, message: 'Too many attempts' }, 'Too many attempts']
  ] satisfies [string, ISkHttpError, string][])('E2 says in plain words why the sign-in failed, and stays open: %s', async (_case, failure, text) => {
    open(false);
    auth.login.mockResolvedValue(failure);
    fill('captain', 'secret');
    fixture.detectChanges();
    action('sign-in')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    const alert = element().querySelector('[role="alert"]')?.textContent;
    expect(alert).toContain(text);
    expect(alert).not.toContain('Http failure');
    expect(dialogRef.close).not.toHaveBeenCalled();
  });

  describe('R4 a user whose configuration KIP cannot use', () => {
    const signInAs = async (startup: boolean): Promise<void> => {
      open(startup);
      signInCheck.signIn.mockResolvedValue('canceled');
      auth.login.mockResolvedValue(null);
      fill('crew', 'secret');
      fixture.detectChanges();
      action('sign-in')?.click();
      await fixture.whenStable();
    };

    it('closes as if nothing happened when they cancel: whoever is signed in stays', async () => {
      await signInAs(false);

      expect(dialogRef.close).toHaveBeenCalledExactlyOnceWith(undefined);
    });

    it('tells the check when the user closes the dialog meanwhile', async () => {
      await signInAs(false);
      const [, , wanted] = signInCheck.signIn.mock.calls[0];
      expect(wanted()).toBe(true);

      state = MatDialogState.CLOSING;

      expect(wanted()).toBe(false);
    });

    it('checks nothing before the sign-in at startup, where nobody can be put back', async () => {
      await signInAs(true);

      expect(signInCheck.signIn).not.toHaveBeenCalled();
      expect(dialogRef.close).toHaveBeenCalledWith('signed-in');
    });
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
    const sso = { enabled: true, autoLogin: false, loginUrl: '/signalk/v1/auth/oidc/login', providerName: 'My Provider' };
    const userField = (): HTMLInputElement | null => element().querySelector('input[formcontrolname="username"]');

    it('D13 offers SSO first, as a plain Sign in, and closes for SSO when chosen', () => {
      open(true, 'anonymous', { sso });
      expect(userField()).toBeNull();
      expect(action('continue')).not.toBeNull();
      expect(action('sso')?.textContent).toContain('Sign in');
      expect(element().textContent).not.toMatch(/SSO|My Provider/);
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

    describe('from the form of a Signal K account', () => {
      const escape = () => keys.next(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27 } as KeyboardEventInit));
      const toForm = (startup: boolean) => {
        open(startup, 'signed-out', { sso });
        action('use-account')?.click();
        fixture.detectChanges();
      };

      it.each<[string, boolean, () => void]>([
        ['the close button, at startup', true, () => action('close')?.click()],
        ['Escape, at startup', true, escape],
        ['the close button, once KIP runs', false, () => action('close')?.click()],
        ['Escape, once KIP runs', false, escape]
      ])('goes back to the ways to sign in with %s, and forgets what was typed', (_how, startup, leave) => {
        toForm(startup);
        fill('captain', 'secret');
        expect(dialogRef.disableClose).toBe(true);

        leave();
        fixture.detectChanges();

        expect(userField()).toBeNull();
        expect(action('sso')).not.toBeNull();
        expect(dialogRef.close).not.toHaveBeenCalled();
        expect(dialogRef.disableClose).toBe(startup);
        action('use-account')?.click();
        fixture.detectChanges();
        expect(userField()?.value).toBe('');
      });

      it('once KIP runs, closes with a click beside it, or with the close button once back', () => {
        toForm(false);
        outside.next(new MouseEvent('click'));
        expect(dialogRef.close).toHaveBeenCalledTimes(1);
        action('close')?.click();
        fixture.detectChanges();
        action('close')?.click();
        expect(dialogRef.close).toHaveBeenCalledTimes(2);
      });

      it('stays while a sign-in is under way', () => {
        toForm(true);
        auth.login.mockReturnValue(new Promise(() => undefined));
        fill('captain', 'secret');
        fixture.detectChanges();
        action('sign-in')?.click();
        fixture.detectChanges();

        escape();
        fixture.detectChanges();

        expect(action('close')?.disabled).toBe(true);
        expect(userField()).not.toBeNull();
      });
    });

    it('C5 has no close button at startup, before the form', () => {
      open(true, 'signed-out', { sso });
      expect(action('close')).toBeNull();
    });
  });
});
