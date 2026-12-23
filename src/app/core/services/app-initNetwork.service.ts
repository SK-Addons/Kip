import { inject, Injectable, Injector } from '@angular/core';
import { HTTP_DISCOVERY_TIMEOUT_MS, SignalKConnectionService } from "./signalk-connection.service";
import { AuthenticationService, needsSignInPage } from '../session/authentication.service';
import type { ConfigService } from '../config/config.service';
import { SsoSignInService } from '../session/sso-sign-in.service';
import { ssoProviderName } from '../session/sso-sign-in.util';
import type { ISsoInfo } from '../interfaces/signalk-auth.interfaces';
import { LocalConfigService } from '../config/local-config.service';
import { BehaviorSubject, Observable, firstValueFrom } from 'rxjs';
import { DialogService } from './dialog.service';
import { ConnectionState, ConnectionStateMachine } from './connection-state-machine.service';
import { InternetReachabilityService } from './internet-reachability.service';
import type { DatasetStreamService } from './dataset-stream.service';

/** Id of the status line under the startup spinner, in index.html. */
const LOADER_STATUS_ID = 'loader-status';
export type TBootstrapStatus = 'starting' | 'ready' | 'degraded';

/** The configuration could not be read; `status` is the HTTP status, 0 without an answer. */
class ConfigurationReadError extends Error {
  constructor(readonly status: number | undefined) {
    super('[AppInit Network Service] The configuration could not be read');
  }
}

/** Every attempt to reach the Signal K server failed: no answer, a refused connection, or an error page. */
class ServerUnreachableError extends Error {
  readonly status = 0;

  constructor() {
    super('[AppInit Network Service] Signal K server unreachable after HTTP retries');
  }
}

/**
 * How the startup ended. 'start': the app starts on this page. 'restart': KIP starts again on the next page
 * load (a reload, or the way back from the SSO provider), so nothing starts on this one.
 */
export type TStartupOutcome = 'start' | 'restart';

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
 * KIP's startup, before Angular creates the app, under the startup spinner of index.html, in two parts.
 * - The app's part (`initNetworkServices()`): connects, checks the session, asks to sign in when needed.
 * - The session's part (`startSession()`, through `SessionStartService`): loads the user's configuration, runs
 *   the first start of a user or device that has none, loads the datasets, then opens the live data stream.
 */
@Injectable()
export class AppNetworkInitService {
  /** A sign-in at startup reloads KIP: the rest of the startup must not run. */
  private restarting = false;

  private readonly connection = inject(SignalKConnectionService);
  private readonly auth = inject(AuthenticationService);
  private readonly localConfig = inject(LocalConfigService);
  private readonly sso = inject(SsoSignInService);
  private readonly connectionStateMachine = inject(ConnectionStateMachine);
  private readonly internetReachability = inject(InternetReachabilityService);
  private readonly injector = inject(Injector);
  /** Why the app's part of the startup failed: the session's part reports it. */
  private appFailure: unknown = null;
  private readonly _bootstrapStatus$ = new BehaviorSubject<TBootstrapStatus>('starting');

  private getErrorStatus(error: unknown): number | undefined {
    if (!error || typeof error !== 'object') {
      return undefined;
    }
    const withStatus = error as { status?: unknown };
    return typeof withStatus.status === 'number' ? withStatus.status : undefined;
  }

  /**
   * Runs the app's part of the startup, before Angular creates the app: connects, checks the session, and asks to
   * sign in when needed. A failure is kept for the session's part, which reports it.
   *
   * @returns 'restart' when KIP restarts (a reload, or the SSO provider): the caller must then hold the
   *   app's start, so nothing reads or writes a configuration on a page that is going away. Else 'start'.
   *
   * @example
   * if (await appNetworkInit.initNetworkServices() === 'restart') await new Promise(() => undefined);
   */
  public async initNetworkServices(): Promise<TStartupOutcome> {
    // The spinner shows the connection steps until the app starts.
    const connectionSteps = this.connectionStateMachine.status$.subscribe(status => this.showStartupStep(status.message));
    this.preloadFonts();
    this.internetReachability.start();
    try {
      // The session check needs only the page's address: it runs while the server is discovered.
      const sessionCheck = this.auth.refreshLoginStatus();
      await this.connectToServer();

      this.showStartupStep('Checking sign-in...');
      const session = await sessionCheck;
      if (session.kind === 'user') this.sso.resetAutoAttempts();
      if (needsSignInPage(session, this.localConfig.signInExpected())) await this.signInAtStartup();
    } catch (error) {
      this.appFailure = error;
    } finally {
      connectionSteps.unsubscribe();
    }
    return this.restarting ? 'restart' : 'start';
  }

  /**
   * Runs the session's part of the startup, once the app's part is done: loads the session's configuration (where
   * it is read follows the session), gives a user or device without one its first configuration, loads the
   * datasets so the widgets find their data, then opens the live data stream. A startup that failed goes on
   * degraded: KIP shows the session without the user's configuration, until the page is reloaded.
   *
   * @param session The session's configuration, first start and datasets.
   * @returns 'restart' when KIP restarts, else 'start'.
   *
   * @example const outcome = await appNetworkInit.startSession({ config, firstStart, datasets });
   */
  public async startSession(session: ISessionStartParts): Promise<TStartupOutcome> {
    const connectionSteps = this.connectionStateMachine.status$.subscribe(status => this.showStartupStep(status.message));
    let degraded = false;
    try {
      if (this.appFailure) throw this.appFailure;
      this.showStartupStep('Loading configuration...');
      const found = await session.config.loadForSession();
      if (found.kind === 'error') throw new ConfigurationReadError(found.status);
      if (found.kind === 'missing') {
        this.showStartupStep('Preparing the configuration...');
        if (!await session.firstStart(found.legacyUpgradeAvailable)) throw new Error('[AppInit Network Service] The first configuration could not be saved');
      }

      // Datasets after authentication, so History API calls are authenticated, and before any widget is created.
      this.showStartupStep('Loading history...');
      await session.datasets.waitUntilReady();
    } catch (error) {
      degraded = true;
      try {
        await this.startDegraded(error);
      } catch (failure) {
        // Signing in again or signing out failed too: KIP still starts, degraded.
        console.error('[AppInit Network Service] The degraded startup failed', failure);
        this._bootstrapStatus$.next('degraded');
      }
    } finally {
      connectionSteps.unsubscribe();
      // KIP restarts: nothing more to start on this page.
      if (!this.restarting) this.finishStartup(degraded);
    }
    return this.restarting ? 'restart' : 'start';
  }

  /** Goes on degraded, so the user gets feedback. A refused session asks to sign in, or restarts. */
  private async startDegraded(error: unknown): Promise<void> {
    const status = this.getErrorStatus(error);
    if (status === 401) {
      // A device the server refuses: forget its access, then the restart offers the normal choice (E6).
      if (this.auth.isDeviceSession()) {
        console.warn("[AppInit Network Service] Initialization failed. The server refuses this device's access.");
        this.auth.deviceAccessRefused();
        this.restart();
        return;
      }
      console.warn("[AppInit Network Service] Initialization failed. Unauthorized access. Asking to sign in.");
      if (await this.signInAtStartup()) return;
      // Continuing without signing in: leave the refused session and start again without an account.
      await this.auth.logout();
      this.restart();
      return;
    }
    if (status === 0) {
      console.warn('[AppInit Network Service] The server could not be reached, or gave no answer.');
    } else {
      console.warn('[AppInit Network Service] Initialization failed. Error: ', JSON.stringify(error));
    }
    console.warn('[AppInit Network Service] Startup continuing in degraded mode to allow UI feedback.');
    this._bootstrapStatus$.next('degraded');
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
      throw new ServerUnreachableError();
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
   * Asks to sign in, in a dialog over the startup spinner, or sends the page to the SSO provider when
   * the server asks for automatic SSO (D14). Signed in: KIP restarts, to connect and load the
   * configuration as that user. SSO: the page leaves and comes back signed in. Continuing without an
   * account: remembered, and startup goes on.
   *
   * @returns True when KIP restarts.
   */
  private async signInAtStartup(): Promise<boolean> {
    const sso = this.auth.session().sso;
    // Automatic SSO (D14): only for someone who chose to sign in on this display, not after a Sign out.
    if (sso.enabled && sso.autoLogin && this.localConfig.signInExpected() && this.sso.autoSignIn(sso) === 'redirected') {
      this.leaveForSso(sso);
      return true;
    }
    const dialogs = this.injector.get(DialogService);
    for (;;) {
      this.showStartupStep('Waiting for sign-in...');
      const result = await firstValueFrom(dialogs.openSignInDialog(true));
      if (result === 'request-device') {
        // Approved: KIP restarts as the device. Else, back to the sign-in dialog.
        if (await this.requestDeviceAccessAtStartup(dialogs)) {
          this.restart();
          return true;
        }
        continue;
      }
      this.localConfig.setSignInExpected(result === 'signed-in' || result === 'sso');
      if (result === 'sso') {
        this.sso.signIn(sso);
        this.leaveForSso(sso);
        return true;
      }
      if (result === 'signed-in') this.restart();
      return result === 'signed-in';
    }
  }

  /**
   * Requests device access from the startup screen (D12): explains it, sends the request over HTTP, and
   * waits for the administrator's answer, which the user can stop waiting for.
   *
   * @returns True when the request was approved and the token kept.
   */
  private async requestDeviceAccessAtStartup(dialogs: DialogService): Promise<boolean> {
    if (!await firstValueFrom(dialogs.openDeviceAccessDialog(true))) return false;
    this.showStartupStep('Waiting for approval...');
    const waiting = dialogs.openDeviceAccessWaitDialog();
    let stopped = false;
    const closed = firstValueFrom(waiting.afterClosed()).then(() => {
      stopped = true;
      this.auth.cancelDeviceAccessRequest();
    });
    const outcome = await this.auth.requestDeviceAccess(this.localConfig.kipUUID());
    if (!stopped) waiting.close();
    await closed;
    if (outcome === 'denied' || outcome === 'failed') {
      await firstValueFrom(dialogs.openChoiceDialog({
        title: outcome === 'denied' ? 'Device access denied' : 'Device access request failed',
        message: [outcome === 'denied'
          ? 'The administrator denied device access for this device.'
          : 'The Signal K server did not accept the request. Check that it accepts device access requests, then try again.'],
        primaryLabel: 'OK'
      }));
    }
    return outcome === 'approved';
  }

  /** The page is leaving for the SSO provider; the rest of this startup is skipped. */
  private leaveForSso(sso: ISsoInfo): void {
    this.restarting = true;
    this.showStartupStep(`Signing in with ${ssoProviderName(sso)}...`);
  }

  /** Reloads KIP; the rest of this startup is skipped. */
  private restart(): void {
    this.restarting = true;
    this.reloadPage();
  }

  private reloadPage(): void {
    window.location.reload();
  }

  /** Writes the step under way under the startup spinner. */
  private showStartupStep(step: string): void {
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
