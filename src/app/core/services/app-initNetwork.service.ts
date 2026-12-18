/**
* This Service uses the APP_INITIALIZER feature to dynamically load
* network service (SignalKConnection & Authentication) when the app is initialized,
* before loading appComponent and other stuff.
*
* @usage must return a Promise in all cases or will block app from loading.
* All execution in this service delays app start. Keep code small and simple.
**/
import { inject, Injectable, Injector, OnDestroy } from '@angular/core';
import { Router } from '@angular/router';
import { IConfig, IConnectionConfig } from "../interfaces/app-settings.interfaces";
import { HTTP_DISCOVERY_TIMEOUT_MS, SignalKConnectionService } from "./signalk-connection.service";
import { AuthenticationService } from './authentication.service';
import { DefaultConnectionConfig } from '../../../default-config/config.blank.const';
import { BehaviorSubject, Observable, Subscription } from 'rxjs';
import { DataService } from './data.service';
import { SignalKDeltaService } from './signalk-delta.service';
import { IStorageRemoteBootstrapContext, StorageService } from './storage.service';
import { ConnectionState, ConnectionStateMachine } from './connection-state-machine.service';
import { InternetReachabilityService } from './internet-reachability.service';
import { DatasetStreamService } from './dataset-stream.service';
import { WidgetDatasetOrchestratorService } from './widget-dataset-orchestrator.service';
import { CONFIG_FILE_VERSION, isAutoUpgradable, PREVIOUS_CONFIG_FILE_VERSION } from './settings.service';

const CONNECTION_CONFIG_KEY = 'connectionConfig';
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

@Injectable()
export class AppNetworkInitService implements OnDestroy {
  private config: IConnectionConfig = { ...DefaultConnectionConfig };
  private isLoggedIn = false;
  private loggedInSubscription?: Subscription;

  private readonly connection = inject(SignalKConnectionService);
  private readonly auth = inject(AuthenticationService);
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

  constructor () {
    this.loggedInSubscription = this.auth.isLoggedIn$.subscribe((isLoggedIn) => {
      this.isLoggedIn = isLoggedIn;
    });
  }

  private getErrorStatus(error: unknown): number | undefined {
    if (!error || typeof error !== 'object') {
      return undefined;
    }
    const withStatus = error as { status?: unknown };
    return typeof withStatus.status === 'number' ? withStatus.status : undefined;
  }

  public async initNetworkServices() {
    let startupDegraded = false;
    // The spinner shows the connection steps until Angular replaces it with the app.
    const connectionSteps = this.connectionStateMachine.status$.subscribe(status => this.showStartupStep(status.message));
    this.loadLocalStorageConfig();
    this.preloadFonts();
    this.internetReachability.start();

    try {
      if (this.config?.signalKUrl !== undefined && this.config.signalKUrl !== null) {
        await this.connectToServer(this.config.signalKUrl);
      }

      if (!this.isLoggedIn && this.config?.signalKUrl && this.config?.useSharedConfig && this.config?.loginName && this.config?.loginPassword) {
        this.showStartupStep('Signing in...');
        await this.login();
      }

      if (this.isLoggedIn && this.config?.useSharedConfig) {
        // Wait for storage to be fully ready before accessing it
        this.showStartupStep('Loading configuration...');
        const storageReady = await this.storage.waitUntilReady();
        if (!storageReady) {
          throw new Error('[AppInit Network Service] StorageService did not become ready in time. Cannot bootstrap remote configuration.');
        } else {
          const remoteConfig = await this.loadSharedConfig(this.config.sharedConfigName);
          const bootstrapContext: IStorageRemoteBootstrapContext = {
            sharedConfigName: this.config.sharedConfigName,
            configFileVersion: CONFIG_FILE_VERSION,
            initConfig: remoteConfig
          };
          this.storage.bootstrapRemoteContext(bootstrapContext);
        }
      }

      this._bootstrapIssue$.next({ reason: 'none' });

      // Seed datasets after authentication (if required) so History API calls are authenticated.
      // This ensures all chart data is ready before any widget components are created.
      this.showStartupStep('Loading history...');
      await this.getDatasetService().waitUntilReady();

      if (!this.isLoggedIn && this.config?.signalKUrl && this.config?.useSharedConfig) {
        this.router.navigate(['/login']); // need to set credentials
      }

    } catch (error) {
      startupDegraded = true;
      const status = this.getErrorStatus(error);
      if (status === 404 && this.config?.useSharedConfig) {
        const legacyUpgradeAvailable = await this.probeLegacyUpgradeAvailability(this.config.sharedConfigName);
        this._bootstrapIssue$.next({
          reason: 'missing-shared-config',
          statusCode: 404,
          sharedConfigName: this.config.sharedConfigName,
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
        console.warn("[AppInit Network Service] Initialization failed. Unauthorized access. Redirecting to login page.");
        await this.router.navigate(['/login']);
      } else {
        console.warn("[AppInit Network Service] Initialization failed. Error: ", JSON.stringify(error));
        await this.router.navigate(['/options']);
      }
      console.warn('[AppInit Network Service] Startup continuing in degraded mode to allow UI feedback.');
      this._bootstrapStatus$.next('degraded');
      return;
    } finally {
      connectionSteps.unsubscribe();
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
   * Connects to the Signal K server. The state machine retries any failed discovery, a request that gets no answer
   * included: startup waits for its last attempt, and goes on as usual when one of them connects.
   */
  private async connectToServer(url: string): Promise<void> {
    try {
      await this.connection.initializeConnection(
        { url, new: false },
        this.config.proxyEnabled,
        this.config.signalKSubscribeAll
      );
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
  private async loadSharedConfig(sharedConfigName: string): Promise<IConfig> {
    try {
      return await this.storage.getConfig('user', sharedConfigName, CONFIG_FILE_VERSION);
    } catch (error) {
      if (this.getErrorStatus(error) !== 404) throw error;
      const previous = await this.storage.getConfig('user', sharedConfigName, PREVIOUS_CONFIG_FILE_VERSION);
      if (!isAutoUpgradable(previous?.app?.configVersion)) throw error;
      return previous;
    }
  }

  private async probeLegacyUpgradeAvailability(sharedConfigName: string): Promise<boolean> {
    if (!sharedConfigName) {
      return false;
    }

    try {
      const legacyConfig = await this.storage.getConfig('user', sharedConfigName, 9) as IConfig;
      const legacyConfigVersion = legacyConfig?.app?.configVersion;
      return legacyConfigVersion === 10;
    } catch {
      return false;
    }
  }

  private async login(): Promise<void> {
    if (!this.isLoggedIn && this.config.useSharedConfig && this.config.loginName && this.config.loginPassword) {
      try {
        await this.auth.login({ usr: this.config.loginName, pwd: this.config.loginPassword });
      } catch (error) {
        const status = this.getErrorStatus(error);
        if (status === 0) {
          await this.router.navigate(['/settings']);
        } else if (status === 401) {
          await this.router.navigate(['/login']);
        }
        throw error;  // Re-throw the error to be handled by the caller
      }
    }
  }

  private setLocalStorageConfig(): void {
    localStorage.setItem(CONNECTION_CONFIG_KEY, JSON.stringify(this.config));
  }

  private loadLocalStorageConfig(): void {
    const raw = localStorage.getItem(CONNECTION_CONFIG_KEY);
    this.config = raw ? JSON.parse(raw) as IConnectionConfig : ({ ...DefaultConnectionConfig } as IConnectionConfig);

    if (!raw) {
      this.config = { ...DefaultConnectionConfig };
      this.config.signalKUrl = window.location.origin;
      console.log(`[AppInit Network Service] Connection Configuration not found. Creating configuration using Auto-Discovery URL: ${this.config.signalKUrl}`);
      this.setLocalStorageConfig();
    } else if (!this.config.signalKUrl) {
      this.config.signalKUrl = window.location.origin;
      this.setLocalStorageConfig();
      console.log(`[AppInit Network Service] Config found with no server URL. Setting Auto-Discovery URL: ${this.config.signalKUrl}`);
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

  ngOnDestroy(): void {
    this.loggedInSubscription?.unsubscribe();
  }
}
