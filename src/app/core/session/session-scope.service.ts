import { ApplicationRef, createEnvironmentInjector, EnvironmentInjector, inject, Service, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import type { TSessionKind } from '../interfaces/signalk-auth.interfaces';
import { LocalConfigService } from '../config/local-config.service';
import { AppLifecycleService } from '../services/app-lifecycle.service';
import { AppNetworkInitService, TSignInOutcome } from '../services/app-initNetwork.service';
import { DashboardService } from '../services/dashboard.service';
import { DialogService } from '../services/dialog.service';
import { ToastService } from '../services/toast.service';
import { AuthenticationService } from './authentication.service';
import { SESSION_PROVIDERS } from './session-providers';
import { SessionStartService } from './session-start.service';

/** Told at the startup sign-in when the user's session ended without them asking (L-C3). */
const SESSION_ENDED_NOTICE = 'Your session has ended. Sign in again.';

/** A session, and who it was started for. */
interface IRunningSession {
  injector: EnvironmentInjector;
  identity: string;
  kind: TSessionKind;
}

/**
 * Owns the user's session: an injector of its own, under the app's, that creates the session's services
 * (`SESSION_PROVIDERS`). `AppComponent` shows the session from it, so pages, widgets and dialogs inject the session's
 * services as any other.
 *
 * It follows the identity: when another user or device takes over, or nobody is signed in any more, it ends the
 * session with all its services and starts another, without reloading the page. Where the sign-in shows and where KIP
 * then opens: `session-scenarios.md`, §6.
 *
 * Code outside the session (a route guard) goes through `injector()`, and keeps nothing of what it gets there.
 *
 * @example const config = inject(SessionScopeService).injector()?.get(ConfigService);
 */
@Service()
export class SessionScopeService {
  private readonly app = inject(EnvironmentInjector);
  private readonly appRef = inject(ApplicationRef);
  private readonly auth = inject(AuthenticationService);
  private readonly localConfig = inject(LocalConfigService);
  private readonly startup = inject(AppNetworkInitService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly dialogs = inject(DialogService);
  private readonly lifecycle = inject(AppLifecycleService);

  /** The session shown; null while one starts or is replaced: a change of identity meanwhile is seen once it shows. */
  private session: IRunningSession | null = null;

  private readonly _injector = signal<EnvironmentInjector | null>(null);
  /** The session's injector; null while there is no session. */
  public readonly injector = this._injector.asReadonly();
  private readonly _shown = signal<EnvironmentInjector | null>(null);
  /** The injector to show the session from; null while the startup screen shows instead. */
  public readonly shown = this._shown.asReadonly();

  constructor() {
    this.auth.identityChanged$.pipe(takeUntilDestroyed()).subscribe(() => void this.follow());
  }

  /**
   * Starts the first session, after the sign-in when one is needed.
   *
   * @returns 'leaving' when the page leaves for the SSO provider: nothing more must start. Else 'done'.
   * @example if (await sessionScope.start() === 'leaving') holdTheApp();
   */
  public async start(): Promise<TSignInOutcome> {
    const { session } = await this.open(null);
    if (!session) return 'leaving';
    this.show(session);
    return 'done';
  }

  /**
   * Goes back to the startup sign-in when a start would show it: this display's connection was reset (L-C4).
   *
   * @example await sessionScope.signInIfNeeded();
   */
  public async signInIfNeeded(): Promise<void> {
    if (this.session && this.startup.needsSignIn()) await this.replace(this.session);
  }

  /** Replaces the session when it is no longer the identity's. */
  private async follow(): Promise<void> {
    if (this.session && this.session.identity !== this.auth.identity()) await this.replace(this.session);
  }

  private async replace(previous: IRunningSession): Promise<void> {
    this.session = null;
    try {
      // The dashboards are the previous user's: the next one starts at the first. Another page stays.
      const onDashboard = previous.injector.get(DashboardService).isDashboardPage();
      await this.end(previous);
      // Back to the startup sign-in, the address too: a reload, or SSO, comes back to the first dashboard.
      if (this.mustSignIn(previous)) await this.openFirstDashboard();
      const { session, askedToSignIn } = await this.open(previous);
      if (!session) return; // the page leaves for the SSO provider
      if (askedToSignIn || onDashboard) await this.openFirstDashboard();
      this.show(session);
    } catch (error) {
      console.error('[Session Scope] The session could not be replaced: reloading KIP', error);
      this.lifecycle.reloadApp();
    }
  }

  /**
   * Starts a session for the identity found, and again while it changes or the server refuses it.
   *
   * @param previous The session it takes the place of; null at the start.
   * @returns The session, not shown yet; null when the page leaves for the SSO provider.
   */
  private async open(previous: IRunningSession | null): Promise<{ session: IRunningSession | null; askedToSignIn: boolean }> {
    let askedToSignIn = false;
    let refused: string | null = null;
    for (;;) {
      if (refused || this.mustSignIn(previous)) {
        askedToSignIn = true;
        // A user who signs out here is not expected any more: only a session that ended by itself needs a word.
        const notice = !refused && previous?.kind === 'user' && this.localConfig.signInExpected() ? SESSION_ENDED_NOTICE : undefined;
        if (await this.startup.signIn(notice, refused) === 'leaving') return { session: null, askedToSignIn };
      }
      const session: IRunningSession = {
        injector: createEnvironmentInjector(SESSION_PROVIDERS, this.app, 'KIP session'),
        identity: this.auth.identity(),
        kind: this.auth.session().kind
      };
      const outcome = await session.injector.get(SessionStartService).start();
      if (outcome === 'start' && session.identity === this.auth.identity()) {
        this._injector.set(session.injector);
        return { session, askedToSignIn };
      }
      session.injector.destroy();
      // The server no longer takes this display: its access is forgotten, then the normal choice (E6).
      if (outcome === 'refused' && this.auth.isDeviceSession()) await this.auth.deviceAccessRefused();
      // Nothing can open for them, and they are still there: only a sign-in can change it.
      refused = outcome !== 'start' && session.identity === this.auth.identity() ? session.identity : null;
      previous = session;
    }
  }

  /** Ends a session: its dialogs, what it shows, then its services. */
  private async end({ injector }: IRunningSession): Promise<void> {
    // A device access request asked for in this session: nobody waits for its answer any more.
    this.auth.cancelDeviceAccessRequest();
    // The sign-in opened over KIP too: it is the app's.
    await Promise.all([injector.get(DialogService).closeAll(), this.dialogs.closeAll()]);
    this._shown.set(null);
    this._injector.set(null);
    this.appRef.tick(); // the pages and widgets go before the services they use
    injector.destroy();
    this.toast.dismiss(); // it spoke to the previous user
  }

  private show(session: IRunningSession): void {
    this.session = session;
    // A user signed in: from now on this display expects one, also after the session expires.
    if (session.kind === 'user') this.localConfig.setSignInExpected(true);
    this._shown.set(session.injector);
    void this.follow(); // the identity may have changed since the last check
  }

  /** Whether the startup sign-in must show: someone was signed in and nobody is, or a start would ask. */
  private mustSignIn(previous: IRunningSession | null): boolean {
    const signedIn = previous?.kind === 'user' || previous?.kind === 'device';
    return (signedIn && this.auth.identity() === 'none') || this.startup.needsSignIn();
  }

  private async openFirstDashboard(): Promise<void> {
    await this.router.navigateByUrl('/');
  }
}
