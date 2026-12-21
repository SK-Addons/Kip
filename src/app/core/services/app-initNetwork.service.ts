/**
* This Service uses the APP_INITIALIZER feature to dynamically load
* network service (SignalKConnection & Authentication) when the app is initialized,
* before loading appComponent and other stuff.
*
* @usage must return a Promise in all cases or will block app from loading.
* All execution in this service delays app start. Keep code small and simple.
**/
import { inject, Injectable, Injector } from '@angular/core';
import { Router } from '@angular/router';
import { IConfig, IConnectionConfig } from "../interfaces/app-settings.interfaces";
import { HTTP_DISCOVERY_TIMEOUT_MS, SignalKConnectionService } from "./signalk-connection.service";
import { AuthenticationService } from '../session/authentication.service';
import { SsoSignInService } from '../session/sso-sign-in.service';
import { ssoProviderName } from '../session/sso-sign-in.util';
import type { ISsoInfo } from '../interfaces/signalk-auth.interfaces';
import { configStorageFor, needsSignInPage } from '../session/config-storage.util';
import { DefaultConnectionConfig, defaultConfig } from '../../../default-config/config.blank.const';
import { BehaviorSubject, Observable, firstValueFrom } from 'rxjs';
import { DialogService } from './dialog.service';
import { DataService } from './data.service';
import { SignalKDeltaService } from './signalk-delta.service';
import { IStorageRemoteBootstrapContext, StorageService } from './storage.service';
import { ConnectionState, ConnectionStateMachine } from './connection-state-machine.service';
import { InternetReachabilityService } from './internet-reachability.service';
import { DatasetStreamService } from './dataset-stream.service';
import { WidgetDatasetOrchestratorService } from './widget-dataset-orchestrator.service';
import { CONFIG_FILE_VERSION, isAutoUpgradable, LATEST_CONFIG_VERSION, PREVIOUS_CONFIG_FILE_VERSION, SHARED_CONFIG_NAME } from './settings.service';

const CONNECTION_CONFIG_KEY = 'connectionConfig';

/** What the upgrade reads from version 12 connection settings; the other fields are dropped. */
interface IConnectionConfigV12 {
  kipUUID: string;
  signalKSubscribeAll?: boolean;
  /** The configuration is on the server, so a user signs in on this device. */
  useSharedConfig?: boolean;
}

/**
 * Keeps only what KIP still needs. The server is always the one that serves KIP, the session cookie
 * replaces the stored user name and password, and the server config name is always `default`.
 */
function upgradeConnectionV12(config: IConnectionConfigV12): IConnectionConfig {
  return {
    configVersion: 13,
    kipUUID: config.kipUUID,
    unsubscribeRemoteSources: config.signalKSubscribeAll === false,
    signInExpected: config.useSharedConfig ?? true
  };
}
/** Id of the status line under the startup spinner, in index.html. */
const LOADER_STATUS_ID = 'loader-status';
export type TBootstrapStatus = 'starting' | 'ready' | 'degraded';
export type TBootstrapIssueReason = 'none' | 'missing-shared-config' | 'network-unreachable' | 'unauthorized' | 'unknown';

/** Every attempt to reach the Signal K server failed: no answer, a refused connection, or an error page. */
class ServerUnreachableError extends Error {
  readonly status = 0;

  constructor() {
    super('[AppInit Network Service] Signal K server unreachable after HTTP retries');
  }
}

export interface IBootstrapIssue {
  reason: TBootstrapIssueReason;
  statusCode?: number;
  sharedConfigName?: string;
  legacyUpgradeAvailable?: boolean;
}

/**
 * How the startup ended. 'start': the app starts on this page. 'restart': KIP starts again on the next page
 * load (a reload, or the way back from the SSO provider), so nothing starts on this one.
 */
export type TStartupOutcome = 'start' | 'restart';

@Injectable()
export class AppNetworkInitService {
  private config: IConnectionConfig = { ...DefaultConnectionConfig };
  /** A sign-in at startup reloads KIP: the rest of the startup must not run. */
  private restarting = false;

  private readonly connection = inject(SignalKConnectionService);
  private readonly auth = inject(AuthenticationService);
  private readonly sso = inject(SsoSignInService);
  private readonly connectionStateMachine = inject(ConnectionStateMachine);
  private readonly router = inject(Router);
  private readonly delta = inject(SignalKDeltaService); // Init to get data before app starts
  private readonly data = inject(DataService); // Init to get data before app starts
  private readonly storage = inject(StorageService); // Init to get data before app starts
  private readonly internetReachability = inject(InternetReachabilityService);
  private readonly injector = inject(Injector);
  private datasetService: DatasetStreamService | null = null;
  private readonly _bootstrapStatus$ = new BehaviorSubject<TBootstrapStatus>('starting');
  private readonly _bootstrapIssue$ = new BehaviorSubject<IBootstrapIssue>({ reason: 'none' });

  private getErrorStatus(error: unknown): number | undefined {
    if (!error || typeof error !== 'object') {
      return undefined;
    }
    const withStatus = error as { status?: unknown };
    return typeof withStatus.status === 'number' ? withStatus.status : undefined;
  }

  /**
   * Runs KIP's startup before Angular creates the app: connects, checks the session, asks to sign in when
   * needed, and loads the configuration.
   *
   * @returns 'restart' when KIP restarts (a reload, or the SSO provider): the caller must then hold the
   *   app's start, so nothing reads or writes a configuration on a page that is going away. Else 'start'.
   *
   * @example
   * if (await appNetworkInit.initNetworkServices() === 'restart') await new Promise(() => undefined);
   */
  public async initNetworkServices(): Promise<TStartupOutcome> {
    await this.runStartup();
    return this.restarting ? 'restart' : 'start';
  }

  private async runStartup(): Promise<void> {
    let startupDegraded = false;
    // The spinner shows the connection steps until Angular replaces it with the app.
    const connectionSteps = this.connectionStateMachine.status$.subscribe(status => this.showStartupStep(status.message));
    this.loadLocalStorageConfig();
    this.preloadFonts();
    this.internetReachability.start();

    try {
      // The session check needs only the page's address: it runs while the server is discovered.
      const sessionCheck = this.auth.refreshLoginStatus();
      await this.connectToServer();

      this.showStartupStep('Checking sign-in...');
      let session = await sessionCheck;
      if (session.kind === 'user') this.sso.resetAutoAttempts();
      if (needsSignInPage(session, this.config.signInExpected)) {
        if (await this.signInAtStartup()) return;
        session = this.auth.session();
      }

      // A signed-in user or device keeps its configuration on the server; anonymous, it stays in the browser.
      if (this.auth.isSignedIn()) {
        // Wait for storage to be fully ready before accessing it
        this.showStartupStep('Loading configuration...');
        const storageReady = await this.storage.waitUntilReady();
        if (!storageReady) {
          throw new Error('[AppInit Network Service] StorageService did not become ready in time. Cannot bootstrap remote configuration.');
        } else {
          const remoteConfig = configStorageFor(session) === 'server-read-only'
            ? await this.loadReadOnlyConfig()
            : await this.loadSharedConfig();
          const bootstrapContext: IStorageRemoteBootstrapContext = {
            sharedConfigName: SHARED_CONFIG_NAME,
            configFileVersion: CONFIG_FILE_VERSION,
            initConfig: remoteConfig
          };
          this.storage.bootstrapRemoteContext(bootstrapContext);
        }
      } else if (session.kind === 'anonymous') {
        await this.seedBrowserConfigFromTemplate();
      }

      this._bootstrapIssue$.next({ reason: 'none' });

      // Seed datasets after authentication (if required) so History API calls are authenticated.
      // This ensures all chart data is ready before any widget components are created.
      this.showStartupStep('Loading history...');
      await this.getDatasetService().waitUntilReady();


    } catch (error) {
      startupDegraded = true;
      const status = this.getErrorStatus(error);
      if (status === 404 && this.auth.isSignedIn()) {
        const legacyUpgradeAvailable = await this.probeLegacyUpgradeAvailability();
        this._bootstrapIssue$.next({
          reason: 'missing-shared-config',
          statusCode: 404,
          sharedConfigName: SHARED_CONFIG_NAME,
          legacyUpgradeAvailable
        });
      } else if (status === 0) {
        this._bootstrapIssue$.next({ reason: 'network-unreachable', statusCode: 0 });
      } else if (status === 401) {
        this._bootstrapIssue$.next({ reason: 'unauthorized', statusCode: 401 });
      } else {
        this._bootstrapIssue$.next({ reason: 'unknown', statusCode: status });
      }

      if (status === 0) {
        if (this.connectionStateMachine.isHTTPConnected()) {
          console.warn('[AppInit Network Service] Server reachable, but a later startup request failed. Skipping fallback route.');
        } else {
          console.warn("[AppInit Network Service] Initialization failed after HTTP retries. Redirecting to settings page.");
          await this.router.navigate(['/options']);
        }
      } else if (status === 401) {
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
      } else {
        console.warn("[AppInit Network Service] Initialization failed. Error: ", JSON.stringify(error));
        await this.router.navigate(['/options']);
      }
      console.warn('[AppInit Network Service] Startup continuing in degraded mode to allow UI feedback.');
      this._bootstrapStatus$.next('degraded');
      return;
    } finally {
      connectionSteps.unsubscribe();
      // KIP reloads after a sign-in at startup: nothing more to start on this page.
      if (!this.restarting) this.finishStartup(startupDegraded);
    }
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
   * Emits detailed bootstrap issue metadata for degraded startup scenarios.
   *
   * @returns {Observable<IBootstrapIssue>} Stream of bootstrap issue descriptors.
   *
   * @example
   * this.appNetworkInit.bootstrapIssue$
   *   .subscribe(issue => console.log(issue.reason, issue.sharedConfigName));
   */
  public get bootstrapIssue$(): Observable<IBootstrapIssue> {
    return this._bootstrapIssue$.asObservable();
  }

  private getDatasetService(): DatasetStreamService {
    if (!this.datasetService) {
      this.datasetService = this.injector.get(DatasetStreamService);
      // Prune right after creation: orphans other than the first one never start, and one that did is stopped.
      this.injector.get(WidgetDatasetOrchestratorService).pruneOrphanDatasets();
    }
    return this.datasetService;
  }

  /**
   * Connects to the Signal K server that serves KIP. The state machine retries any failed discovery, a request that
   * gets no answer included: startup waits for its last attempt, and goes on as usual when one of them connects.
   */
  private async connectToServer(): Promise<void> {
    try {
      await this.connection.initializeConnection(!this.config.unsubscribeRemoteSources);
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
   * Gets the shared configuration from the current file. On the first start after an update from KIP 3 or 4
   * it is only in the previous file: KIP then starts with that one, and upgrades it.
   */
  private async loadSharedConfig(): Promise<IConfig> {
    try {
      return await this.storage.getConfig('user', SHARED_CONFIG_NAME, CONFIG_FILE_VERSION);
    } catch (error) {
      if (this.getErrorStatus(error) !== 404) throw error;
      const previous = await this.storage.getConfig('user', SHARED_CONFIG_NAME, PREVIOUS_CONFIG_FILE_VERSION);
      if (!isAutoUpgradable(previous?.app?.configVersion)) throw error;
      return previous;
    }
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
    if (sso.enabled && sso.autoLogin && this.config.signInExpected && this.sso.autoSignIn(sso) === 'redirected') {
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
      this.config.signInExpected = result === 'signed-in' || result === 'sso';
      this.setLocalStorageConfig();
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
    const outcome = await this.auth.requestDeviceAccess(this.config.kipUUID);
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

  /**
   * Gets the configuration of a read-only account or device: its own, when an admin placed one on the
   * server, else the default configuration template, else KIP's blank configuration. Read-only principals
   * cannot save, so there is no first-start prompt and no upgrade of an older file.
   */
  private async loadReadOnlyConfig(): Promise<IConfig> {
    try {
      return await this.storage.getConfig('user', SHARED_CONFIG_NAME, CONFIG_FILE_VERSION);
    } catch (error) {
      if (this.getErrorStatus(error) !== 404) throw error;
      return await this.storage.getDefaultConfigTemplate(CONFIG_FILE_VERSION, LATEST_CONFIG_VERSION) ?? structuredClone(defaultConfig);
    }
  }

  /**
   * A browser without an account starts from the default configuration template the first time, when
   * the admin published one: it is copied to the browser, which keeps it from then on.
   */
  private async seedBrowserConfigFromTemplate(): Promise<void> {
    if (localStorage.getItem('appConfig') !== null) return;
    const template = await this.storage.getDefaultConfigTemplate(CONFIG_FILE_VERSION, LATEST_CONFIG_VERSION);
    if (!template) return;
    localStorage.setItem('appConfig', JSON.stringify(template.app));
    localStorage.setItem('dashboardsConfig', JSON.stringify(template.dashboards));
    localStorage.setItem('themeConfig', JSON.stringify(template.theme));
    console.log('[AppInit Network Service] Browser configuration started from the default configuration template');
  }

  private async probeLegacyUpgradeAvailability(): Promise<boolean> {
    try {
      const legacyConfig = await this.storage.getConfig('user', SHARED_CONFIG_NAME, 9) as IConfig;
      const legacyConfigVersion = legacyConfig?.app?.configVersion;
      return legacyConfigVersion === 10;
    } catch {
      return false;
    }
  }

  private setLocalStorageConfig(): void {
    localStorage.setItem(CONNECTION_CONFIG_KEY, JSON.stringify(this.config));
  }

  private loadLocalStorageConfig(): void {
    const raw = localStorage.getItem(CONNECTION_CONFIG_KEY);
    this.config = raw ? JSON.parse(raw) as IConnectionConfig : { ...DefaultConnectionConfig };

    if (!raw) {
      console.log('[AppInit Network Service] Connection Configuration not found. Creating default configuration');
      this.setLocalStorageConfig();
    }

    if (this.config.configVersion == 9) {
      this.config.configVersion = 10;
      this.setLocalStorageConfig();
      console.log(`[AppInit Network Service] Upgrading Connection version from 9 to 10`);
    }
    if (this.config.configVersion == 10) {
      this.config.configVersion = 11;
      this.setLocalStorageConfig();
      console.log(`[AppInit Network Service] Upgrading Connection version from 10 to 11`);
    }
    if (this.config.configVersion == 11) {
      this.config.configVersion = 12;
      this.setLocalStorageConfig();
      console.log(`[AppInit Network Service] Upgrading Connection version from 11 to 12`);
    }
    if (this.config.configVersion == 12) {
      this.config = upgradeConnectionV12(this.config as IConnectionConfigV12);
      this.setLocalStorageConfig();
      console.log(`[AppInit Network Service] Upgrading Connection version from 12 to 13`);
    }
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
