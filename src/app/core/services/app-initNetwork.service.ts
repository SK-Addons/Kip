import { inject, Service, signal } from '@angular/core';
import { HTTP_DISCOVERY_TIMEOUT_MS, SignalKConnectionService } from "./signalk-connection.service";
import { AuthenticationService, needsSignInPage } from '../session/authentication.service';
import type { ConfigService } from '../config/config.service';
import { SsoSignInService } from '../session/sso-sign-in.service';
import { ssoProviderName } from '../session/sso-sign-in.util';
import { LocalConfigService } from '../config/local-config.service';
import { BehaviorSubject, Observable, firstValueFrom } from 'rxjs';
import { DialogService } from './dialog.service';
import { ConnectionState, ConnectionStateMachine } from './connection-state-machine.service';
import { InternetReachabilityService } from './internet-reachability.service';
import type { DatasetStreamService } from './dataset-stream.service';

/** Id of the status line under the startup spinner, in index.html. */
const LOADER_STATUS_ID = 'loader-status';
export type TBootstrapStatus = 'starting' | 'ready' | 'degraded';

/** Told when the server took the sign-in, but does not know this browser afterwards. */
const SIGN_IN_NOT_KEPT_NOTICE = 'The server accepted the sign-in, but this browser did not keep it. Check that cookies are allowed for this address, then try again.';

/** Told when the page around KIP does not let it leave for the SSO provider. */
const SSO_BLOCKED_NOTICE = 'The page KIP is shown in does not let it open the sign-in page. Open KIP in its own tab to sign in this way.';

/** Told when this display's device access has just ended (E6). */
const DEVICE_ACCESS_ENDED_NOTICE = 'This display\'s device access was removed or has expired. Sign in, or request device access again.';

/** How the sign-in ended: someone is signed in or continues without, or the page is leaving for the SSO provider. */
export type TSignInOutcome = 'done' | 'leaving';

/** How the session's start ended. 'refused': the server refused the configuration to this user or device (401). */
export type TSessionStartOutcome = 'start' | 'refused';

/** What the session's start needs from the session: its configuration, its first start and its datasets. */
export interface ISessionStartParts {
  config: Pick<InstanceType<typeof ConfigService>, 'loadForSession'>;
  /**
   * Gives a user or device that has no configuration on the server yet its first one.
   *
   * @param olderConfig An older KIP configuration is on the server.
   * @returns False when the configuration it gives could not be saved.
   */
  firstStart(olderConfig: boolean): Promise<boolean>;
  datasets: Pick<DatasetStreamService, 'waitUntilReady'>;
}

/**
 * The steps of KIP's startup. `SessionScopeService` runs them, and runs the sign-in and the session's part again when
 * another user or device takes over while KIP runs.
 * - The app's part, once (`initNetworkServices()`): connects and checks the session.
 * - The sign-in (`signIn()`), when `needsSignIn()` or when a session has ended.
 * - The session's part (`startSession()`, through `SessionStartService`): loads the user's configuration, runs
 *   the first start of a user or device that has none, loads the datasets, then opens the live data stream.
 */
@Service()
export class AppNetworkInitService {
  private readonly connection = inject(SignalKConnectionService);
  private readonly auth = inject(AuthenticationService);
  private readonly localConfig = inject(LocalConfigService);
  private readonly sso = inject(SsoSignInService);
  private readonly connectionStateMachine = inject(ConnectionStateMachine);
  private readonly internetReachability = inject(InternetReachabilityService);
  private readonly dialogs = inject(DialogService);
  /** Why the app's part of the startup failed: the session's part reports it. */
  private appFailure: unknown = null;
  private readonly _bootstrapStatus$ = new BehaviorSubject<TBootstrapStatus>('starting');
  private readonly _startupStep = signal('');
  /** The step under way, for the startup spinner once Angular runs. */
  public readonly startupStep = this._startupStep.asReadonly();

  /**
   * Runs the app's part of the startup, before Angular creates the app: connects and checks the session. A failure
   * is kept for the session's part, which reports it.
   *
   * @example await appNetworkInit.initNetworkServices();
   */
  public async initNetworkServices(): Promise<void> {
    // The spinner shows the connection steps until the app starts.
    const connectionSteps = this.connectionStateMachine.status$.subscribe(status => this.showStartupStep(status.message));
    this.preloadFonts();
    this.internetReachability.start();
    try {
      // The session check needs only the page's address: it runs while the server is discovered.
      const sessionCheck = this.auth.refreshLoginStatus();
      await this.connectToServer();

      this.showStartupStep('Checking sign-in...');
      if ((await sessionCheck).kind === 'user') this.sso.resetAutoAttempts();
    } catch (error) {
      this.appFailure = error;
    } finally {
      connectionSteps.unsubscribe();
    }
  }

  /**
   * Whether KIP must ask to sign in before a session starts: nobody is signed in, and the server requires it or this
   * display expects a user. Not when the server could not be reached: there is nothing to sign in to.
   *
   * @returns True to call `signIn()`.
   * @example if (appNetworkInit.needsSignIn()) await appNetworkInit.signIn();
   */
  public needsSignIn(): boolean {
    return this.appFailure === null && needsSignInPage(this.auth.session(), this.localConfig.signInExpected());
  }

  /**
   * Runs the session's part of the startup: loads the session's configuration (where it is read follows the
   * session), gives a user or device without one its first configuration, loads the datasets so the widgets find
   * their data, then opens the live data stream. A startup that failed goes on degraded: KIP shows the session
   * without the user's configuration, until the page is reloaded.
   *
   * @param session The session's configuration, first start and datasets.
   * @returns 'refused' when the server refused the configuration: nothing is open. Else 'start'.
   *
   * @example const outcome = await appNetworkInit.startSession({ config, firstStart, datasets });
   */
  public async startSession(session: ISessionStartParts): Promise<TSessionStartOutcome> {
    const connectionSteps = this.connectionStateMachine.status$.subscribe(status => this.showStartupStep(status.message));
    let degraded = false;
    try {
      const failure = this.appFailure;
      this.appFailure = null; // told once: a later session has its own start
      if (failure) throw failure;
      // KIP may have started before the server: another session connects first.
      if (!this.connectionStateMachine.isHTTPConnected()) await this.connectToServer();
      this.showStartupStep('Loading configuration...');
      const found = await session.config.loadForSession();
      if (found.kind === 'error') {
        if (found.status !== 401) throw new Error(`[AppInit Network Service] The configuration could not be read (HTTP ${found.status ?? 0})`);
        console.warn('[AppInit Network Service] The server refused the configuration to this user or device.');
        return 'refused';
      }
      if (found.kind === 'missing') {
        this.showStartupStep('Preparing the configuration...');
        if (!await session.firstStart(found.legacyUpgradeAvailable)) throw new Error('[AppInit Network Service] The first configuration could not be saved');
      }

      // Datasets after authentication, so History API calls are authenticated, and before any widget is created.
      this.showStartupStep('Loading history...');
      await session.datasets.waitUntilReady();
    } catch (error) {
      degraded = true;
      console.warn('[AppInit Network Service] Startup continuing in degraded mode to allow UI feedback.', error);
      this._bootstrapStatus$.next('degraded');
    } finally {
      connectionSteps.unsubscribe();
    }
    this.finishStartup(degraded);
    return 'start';
  }

  /**
   * Undoes `startSession()`, once the session's services are gone and their live connection with them: nothing connects
   * again until another session starts.
   *
   * @example inject(DestroyRef).onDestroy(() => this.appNetworkInit.endSession());
   */
  public endSession(): void {
    this.connectionStateMachine.stopWebSocket();
  }

  /** Marks startup done (or degraded), then opens the WebSocket. */
  private finishStartup(startupDegraded: boolean): void {
    if (!startupDegraded) {
      this._bootstrapStatus$.next('ready');
    }
    console.log("[AppInit Network Service] Initialization completed");
    // Enable WebSocket functionality now that initialization is complete
    this.connectionStateMachine.enableWebSocketMode();

    // Start WebSocket connection if HTTP discovery was successful
    if (this.connectionStateMachine.isHTTPConnected()) {
      console.log("[AppInit Network Service] Starting WebSocket connection after initialization");
      this.connectionStateMachine.startWebSocketConnection();
    }
  }

  /**
   * Emits the APP_INITIALIZER bootstrap lifecycle status.
   *
   * @returns {Observable<TBootstrapStatus>} Stream of bootstrap status values.
   *
   * @example
   * this.appNetworkInit.bootstrapStatus$
   *   .subscribe(status => console.log('Bootstrap status', status));
   */
  public get bootstrapStatus$(): Observable<TBootstrapStatus> {
    return this._bootstrapStatus$.asObservable();
  }

  /**
   * Connects to the Signal K server that serves KIP. The state machine retries any failed discovery, a request that
   * gets no answer included: startup waits for its last attempt, and goes on as usual when one of them connects.
   */
  private async connectToServer(): Promise<void> {
    try {
      await this.connection.initializeConnection();
    } catch (error) {
      console.warn('[AppInit Network Service] Connection failed. Waiting for the HTTP retries.', error);
      const finalState = await this.waitForHttpRetryCompletion();
      if (finalState === ConnectionState.HTTPConnected || this.connectionStateMachine.isHTTPConnected()) {
        console.log('[AppInit Network Service] Connection recovered during the HTTP retries.');
        return;
      }
      throw new Error('[AppInit Network Service] Signal K server unreachable after HTTP retries', { cause: error });
    }
  }

  private async waitForHttpRetryCompletion(timeoutMs?: number): Promise<ConnectionState | null> {
    // Each retry can take as long as its request timeout, on top of the delays between them.
    const effectiveTimeoutMs = timeoutMs ?? this.connectionStateMachine.getHttpRetryWindowMs(2000, HTTP_DISCOVERY_TIMEOUT_MS);
    const terminalStates = new Set<ConnectionState>([
      ConnectionState.HTTPConnected,
      ConnectionState.PermanentFailure,
    ]);

    const current = this.connectionStateMachine.currentState;
    if (terminalStates.has(current)) {
      return current;
    }

    return new Promise<ConnectionState | null>((resolve) => {
      const timeoutId = window.setTimeout(() => {
        subscription.unsubscribe();
        resolve(null);
      }, effectiveTimeoutMs);

      const subscription = this.connectionStateMachine.state$.subscribe((state: ConnectionState) => {
        if (!terminalStates.has(state)) {
          return;
        }

        clearTimeout(timeoutId);
        subscription.unsubscribe();
        resolve(state);
      });
    });
  }

  /**
   * Asks to sign in, in a dialog over the startup spinner, or sends the page to the SSO provider when the server asks
   * for automatic SSO (D14). Ends once someone is signed in (a user, or this display approved as a device), or
   * chooses to continue without an account, which is remembered. At once when someone already is.
   *
   * @param notice Why the user must sign in again, when they did not ask for it.
   * @param refused The identity whose configuration the server refused: still signed in, it must sign in again.
   * @returns 'leaving' when the page leaves for the SSO provider: it comes back signed in, on a new page load.
   * @example if (await appNetworkInit.signIn() === 'leaving') holdTheApp();
   */
  public async signIn(notice?: string, refused: string | null = null): Promise<TSignInOutcome> {
    const sso = this.auth.session().sso;
    // Automatic SSO (D14): only for someone who chose to sign in on this display, not after a Sign out.
    if (sso.enabled && sso.autoLogin && this.localConfig.signInExpected() && this.sso.autoSignIn(sso) === 'redirected') {
      this.showStartupStep(`Signing in with ${ssoProviderName(sso)}...`);
      return 'leaving';
    }
    if (this.auth.consumeDeviceAccessEnded()) notice = DEVICE_ACCESS_ENDED_NOTICE;
    // Whoever signs in, here or in another tab of this browser, ends the sign-in, whichever of its dialogs shows.
    const someoneSignedIn = () => this.auth.isSignedIn() && this.auth.identity() !== refused;
    const watch = this.auth.identityChanged$.subscribe(() => {
      if (someoneSignedIn()) void this.dialogs.closeAll();
      else refused = null; // gone: the same user may sign in again
    });
    try {
      while (!someoneSignedIn()) {
        this.showStartupStep('Waiting for sign-in...');
        switch (await firstValueFrom(this.dialogs.openSignInDialog(true, notice))) {
          case 'signed-in':
            // Also the user whose configuration the server refused, signed in again.
            if (this.auth.isUserSession()) return this.signedIn();
            notice = SIGN_IN_NOT_KEPT_NOTICE;
            break;
          case 'request-device':
            await this.requestDeviceAccessAtStartup();
            break;
          case 'sso':
            try {
              this.sso.signIn(sso);
            } catch (error) {
              console.warn('[AppInit Network Service] The page could not leave for the SSO provider', error);
              notice = SSO_BLOCKED_NOTICE;
              break;
            }
            this.localConfig.setSignInExpected(true);
            this.showStartupStep(`Signing in with ${ssoProviderName(sso)}...`);
            return 'leaving';
          case 'continue':
            this.localConfig.setSignInExpected(false);
            // A user whose configuration the server refused is left behind too.
            if (this.auth.isUserSession()) await this.auth.logout();
            return 'done';
        }
      }
      return this.signedIn();
    } finally {
      watch.unsubscribe();
    }
  }

  private signedIn(): TSignInOutcome {
    if (this.auth.isUserSession()) this.sso.resetAutoAttempts();
    return 'done';
  }

  /**
   * Requests device access from the startup screen (D12): explains it, sends the request over HTTP, and
   * waits for the administrator's answer, which the user can stop waiting for. Approved, the display is signed in.
   */
  private async requestDeviceAccessAtStartup(): Promise<void> {
    if (!await firstValueFrom(this.dialogs.openDeviceAccessDialog(true))) return;
    this.showStartupStep('Waiting for approval...');
    const waiting = this.dialogs.openDeviceAccessWaitDialog();
    let stopped = false;
    const closed = firstValueFrom(waiting.afterClosed()).then(() => {
      stopped = true;
      this.auth.cancelDeviceAccessRequest();
    });
    const outcome = await this.auth.requestDeviceAccess(this.localConfig.kipUUID());
    if (!stopped) waiting.close();
    await closed;
    if (outcome === 'denied' || outcome === 'failed') {
      await firstValueFrom(this.dialogs.openChoiceDialog({
        title: outcome === 'denied' ? 'Device access denied' : 'Device access request failed',
        message: [outcome === 'denied'
          ? 'The administrator denied device access for this device.'
          : 'The Signal K server did not accept the request. Check that it accepts device access requests, then try again.'],
        primaryLabel: 'OK'
      }));
    }
  }

  /** Shows the step under way under the startup spinner: index.html's before Angular runs, then the startup screen's. */
  private showStartupStep(step: string): void {
    this._startupStep.set(step);
    const statusLine = document.getElementById(LOADER_STATUS_ID);
    if (statusLine) statusLine.textContent = step;
  }

  private preloadFonts(): void {
    // Load the fonts before the first canvas draw: canvas text does not trigger a repaint when a font arrives late.
    ['300', '400', '500', '700'].forEach(weight =>
      document.fonts.load(`${weight} 1em Roboto`).catch(err =>
        console.log(`[AppInit Network Service] Error loading fonts: ${err}`)));
  }

}
