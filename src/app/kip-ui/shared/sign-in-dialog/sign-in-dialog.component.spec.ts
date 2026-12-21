import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LoginPageComponent } from './login-page.component';
import { AuthenticationService } from '../../../core/services/authentication.service';
import { DashboardService } from '../../../core/services/dashboard.service';
import { SettingsService } from '../../../core/services/settings.service';
import { SignalKConnectionService } from '../../../core/services/signalk-connection.service';
import type { ISession } from '../../../core/interfaces/signalk-auth.interfaces';
import type { ISkHttpError } from '../../../core/interfaces/signalk-http.interfaces';
import { sessionOf } from '../../../../test-helpers/session.test-helper';

describe('LoginPageComponent', () => {
  let fixture: ComponentFixture<LoginPageComponent>;
  const session = signal<ISession>(sessionOf('signed-out'));
  const auth = { session, login: vi.fn<(user: string, password: string) => Promise<ISkHttpError | null>>() };
  const dashboard = { navigateToActive: vi.fn() };
  const settings = { setSignInExpected: vi.fn() };

  const element = (): HTMLElement => fixture.nativeElement;
  const buttonNamed = (label: string): HTMLButtonElement | undefined =>
    Array.from(element().querySelectorAll('button')).find(button => button.textContent?.trim() === label);
  const fill = (user: string, password: string): void => {
    for (const [name, value] of [['username', user], ['password', password]]) {
      const input = element().querySelector<HTMLInputElement>(`input[formcontrolname="${name}"]`);
      if (!input) throw new Error(`no ${name} field`);
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }
  };

  beforeEach(() => {
    session.set(sessionOf('signed-out'));
    auth.login.mockReset();
    dashboard.navigateToActive.mockClear();
    settings.setSignInExpected.mockClear();
    TestBed.configureTestingModule({
      imports: [LoginPageComponent],
      providers: [
        { provide: AuthenticationService, useValue: auth },
        { provide: DashboardService, useValue: dashboard },
        { provide: SettingsService, useValue: settings },
        { provide: SignalKConnectionService, useValue: { serverUrl: 'http://boat.local:3000', serverVersion$: new BehaviorSubject('2.38.2') } }
      ]
    });
    fixture = TestBed.createComponent(LoginPageComponent);
    fixture.detectChanges();
  });

  it('signs in with the user and password, and remembers that this device signs in', async () => {
    auth.login.mockResolvedValue(null);
    fill('captain', 'secret');
    buttonNamed('Sign in')?.click();
    await fixture.whenStable();

    expect(auth.login).toHaveBeenCalledWith('captain', 'secret');
    expect(settings.setSignInExpected).toHaveBeenCalledWith(true);
  });

  it('says so when the user or password is wrong', async () => {
    auth.login.mockResolvedValue({ reason: 'unauthorized', statusCode: 401, message: 'Invalid' });
    fill('captain', 'wrong');
    buttonNamed('Sign in')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(element().textContent).toContain('Wrong user or password.');
  });

  it('offers to continue without signing in only on a server that lets anyone read', () => {
    expect(buttonNamed('Continue without signing in')).toBeUndefined();

    session.set(sessionOf('anonymous'));
    fixture.detectChanges();
    buttonNamed('Continue without signing in')?.click();

    expect(settings.setSignInExpected).toHaveBeenCalledWith(false);
    expect(dashboard.navigateToActive).toHaveBeenCalled();
  });

  it.each(['open', 'device'] as const)('leaves when there is nothing to sign in to (%s)', kind => {
    session.set(sessionOf(kind));
    fixture.detectChanges();
    expect(dashboard.navigateToActive).toHaveBeenCalled();
  });

  it('shows the server version and address', () => {
    expect(element().textContent).toContain('Signal K server 2.38.2 · boat.local:3000');
  });
});
