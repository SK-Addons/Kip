import { inject, Service, signal } from '@angular/core';
import { SignalKConnectionService } from "./signalk-connection.service";
import { AuthenticationService, needsSignInPage } from '../session/authentication.service';
import type { TConfigLoad } from '../config/config-loader';
import type { ConfigService } from '../config/config.service';
import { StartupProblem, StartupRetryService } from '../session/startup-retry.service';
import { SsoSignInService } from '../session/sso-sign-in.service';
import { ssoProviderName } from '../session/sso-sign-in.util';
import { LocalConfigService } from '../config/local-config.service';
import { firstValueFrom } from 'rxjs';
import { DialogService } from './dialog.service';
import { ConnectionStateMachine } from './connection-state-machine.service';
import { InternetReachabilityService } from './internet-reachability.service';
import type { DatasetStreamService } from './dataset-stream.service';

/** Id of the status line under the startup spinner, in index.html. */
const LOADER_STATUS_ID = 'loader-status';

/** What failed, told to the user when a step of the startup does not succeed. */
const UNREACHABLE = 'Cannot reach the Signal K server.';
const CONFIGURATION_NOT_READ = 'The Signal K server could not read your configuration.';
const CONFIGURATION_NOT_SAVED = 'The Signal K server could not save your new configuration.';

/** Told when the server took the sign-in, but does not know this browser afterwards. */
const SIGN_IN_NOT_KEPT_NOTICE = 'The server accepted the sign-in, but this browser did not keep it. Check that cookies are allowed for this address, then try again.';

/** Told when the page around KIP does not let it leave for the SSO provider. */
const SSO_BLOCKED_NOTICE = 'The page KIP is shown in does not let it open the sign-in page. Open KIP in its own tab to sign in this way.';

/** Told when this display's device access has just ended (E6). */
const DEVICE_ACCESS_ENDED_NOTICE = 'This display\'s device access was removed or has expired. Sign in, or request device access again.';

/** How the sign-in ended: someone is signed in or continues without, or the page is leaving for the SSO provider. */
export type TSignInOutcome = 'done' | 'leaving';

/**
 * How the session's start ended. 'refused': the server refused the configuration to this user or device (401).
 * 'canceled': KIP cannot use their configuration, and they chose not to start fresh.
 */
export type TSessionStartOutcome = 'start' | 'refused' | 'canceled';

/** The configuration of an older KIP, which this one can upgrade. */
export type TOlderConfig = Omit<Extract<TConfigLoad, { kind: 'loaded' }>, 'kind'> & { kind: 'older' };

/** What reading the configuration gave. 'refused': the server refused it (401). */
type TConfigurationRead = Exclude<TConfigLoad, { kind: 'error' }> | TOlderConfig | 'refused';

/** What the session's start needs from the session: its configuration, its first start and its datasets. */
export interface ISessionStartParts {
  config: Pick<InstanceType<typeof ConfigService>, 'loadForSession' | 'access' | 'status'>;
  /**
   * Gives a user or device that has no configuration on the server yet its first one.
   *
   * @returns How to save the configuration it gives: false when it could not be. It can be tried again.
   */
  firstStart(): Promise<() => Promise<boolean>>;
  /**
   * Asks what to do about the configuration of an older KIP: upgrade it, or start fresh.
   *
   * @param found What was read.
   * @returns 'upgrade' to go on with it, or how to start fresh in its place, which can be tried again.
   */
  olderFound(found: TOlderConfig): Promise<(() => Promise<boolean>) | 'upgrade'>;
  /**
   * Asks what to do about a configuration KIP cannot use.
   *
   * @param found What was read, and why KIP cannot use it.
   * @returns How to start fresh in its place, which can be tried again; 'canceled' to change nothing; 'again' to read it
   *   again, where nobody else can sign in.
   */
  startFresh(found: Extract<TConfigLoad, { kind: 'unusable' }>): Promise<(() => Promise<boolean>) | 'canceled' | 'again'>;
  datasets: Pick<DatasetStreamService, 'waitUntilReady'>;
}

/**
 * The steps of KIP's startup. `SessionScopeService` runs them, and runs the sign-in and the session's part again when
 * another user or device takes over while KIP runs.
 * - The app's part, once (`initNetworkServices()`): connects and checks the session.
 * - The sign-in (`signIn()`), when `needsSignIn()` or when a session has ended.
 * - The session's part (`startSession()`, through `SessionStartService`): loads the user's configuration, runs
 *   the first start of a user or device that has none, loads the datasets, then opens the live data stream.
 *
 * A step the server or the connection makes fail is tried until it succeeds (`StartupRetryService`): KIP never shows a
 * session without its configuration, where nothing would be saved.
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
  private readonly retry = inject(StartupRetryService);
  private readonly _startupStep = signal('');
  /** The step under way, for the startup spinner once Angular runs. */
  public readonly startupStep = this._startupStep.asReadonly();

  /**
   * Runs the app's part of the startup, before Angular creates the app: connects and checks the session.
   *
   * @returns Settles once the server answers, however long it takes.
   * @example await appNetworkInit.initNetworkServices();
   */
  public async initNetworkServices(): Promise<void> {
    this.preloadFonts();
    this.internetReachability.start();
    await this.retry.untilDone(() => this.connect(), step => this.showStartupStep(step));
  }

  private async connect(): Promise<void> {
    this.showStartupStep('Connecting to the Signal K server...');
    // The session check needs only the page's address: it runs while the server is discovered.
    const sessionCheck = this.auth.refreshLoginStatus();
    try {
      await this.connection.initializeConnection();
    } catch (error) {
      throw new StartupProblem(UNREACHABLE, error);
    }
    this.showStartupStep('Checking sign-in...');
    const { kind } = await sessionCheck;
    if (kind === 'unknown') throw new StartupProblem(UNREACHABLE);
    if (kind === 'user') this.sso.resetAutoAttempts();
  }

  /**
   * Whether KIP must ask to sign in before a session starts: nobody is signed in, and the server requires it or this
   * display expects a user.
   *
   * @returns True to call `signIn()`.
   * @example if (appNetworkInit.needsSignIn()) await appNetworkInit.signIn();
   */
  public needsSignIn(): boolean {
    return needsSignInPage(this.auth.session(), this.localConfig.signInExpected());
  }

  /**
   * Runs the session's part of the startup: loads the session's configuration (where it is read follows the
   * session), gives a user or device without one its first configuration, loads the datasets so the widgets find
   * their data, then opens the live data stream.
   *
   * @param session The session's configuration, first start and datasets.
   * @returns 'refused' or 'canceled' when nothing opens for this user or device. Else 'start', also when someone
   *   else took over meanwhile: the caller compares the identity.
   *
   * @example const outcome = await appNetworkInit.startSession({ config, firstStart, datasets });
   */
  public async startSession(session: ISessionStartParts): Promise<TSessionStartOutcome> {
    const identity = this.auth.identity();
    const show = (step: string): void => this.showStartupStep(step);
    const read = (): Promise<TConfigurationRead> => this.readConfiguration(session);
    let found: TConfigurationRead | 'saved' | null = await this.retry.untilDone(read, show, identity);
    while (found !== 'saved') {
      if (!found) return 'start';
      if (found === 'refused') return 'refused';
      if (found.kind === 'loaded') break;
      show('');
      const next = await this.ask(session, found);
      if (next === 'canceled') return 'canceled';
      if (next === 'upgrade') break; // the session shows its progress
      found = await this.retry.untilDone(next === 'again' ? read : this.savingFirst(next, found.kind, session), show, identity);
    }

    // Datasets after authentication, so History API calls are authenticated, and before any widget is created.
    show('Loading history...');
    await session.datasets.waitUntilReady();
    this.connectionStateMachine.enableWebSocketMode();
    this.connectionStateMachine.startWebSocketConnection();
    return 'start';
  }

  /** The question of the session's start for what was found. */
  private ask(session: ISessionStartParts, found: Exclude<TConfigurationRead, 'refused' | { kind: 'loaded' }>): Promise<(() => Promise<boolean>) | 'upgrade' | 'canceled' | 'again'> {
    switch (found.kind) {
      case 'missing': return session.firstStart();
      case 'older': return session.olderFound(found);
      case 'unusable': return session.startFresh(found);
    }
  }

  private async readConfiguration(session: ISessionStartParts): Promise<TConfigurationRead> {
    this.showStartupStep('Loading configuration...');
    const found = await session.config.loadForSession();
    // Read-only access cannot choose: nothing can be saved.
    if (found.kind === 'loaded' && session.config.status() === 'upgrade-required' && session.config.access().canReplace) return { ...found, kind: 'older' };
    if (found.kind !== 'error') return found;
    if (found.status === 401) {
      console.warn('[AppInit Network Service] The server refused the configuration to this user or device.');
      return 'refused';
    }
    throw new StartupProblem(found.status ? CONFIGURATION_NOT_READ : UNREACHABLE, `HTTP ${found.status ?? 'none'}`);
  }

  /**
   * The step that saves the configuration a session starts from. A new try looks again first: meanwhile, the same user
   * may have started on another display, whose dashboards must stay, or have lost their access.
   *
   * @returns The step. It gives 'saved', or what it found instead of what the save was for.
   */
  private savingFirst(save: () => Promise<boolean>, was: 'missing' | 'older' | 'unusable', session: ISessionStartParts): () => Promise<TConfigurationRead | 'saved'> {
    const storage = session.config.access().storage;
    let tried = false;
    return async () => {
      if (tried) {
        await this.auth.refreshLoginStatus();
        const now = await this.readConfiguration(session);
        if (now === 'refused' || now.kind !== was || session.config.access().storage !== storage) return now;
      }
      tried = true;
      this.showStartupStep('Preparing the configuration...');
      if (await save()) return 'saved';
      throw new StartupProblem(CONFIGURATION_NOT_SAVED);
    };
  }

  /**
   * Tells that the startup stopped on an error KIP did not expect, instead of a spinner that never ends.
   *
   * @param error The error.
   * @example try { await start(); } catch (error) { appNetworkInit.startupFailed(error); }
   */
  public startupFailed(error: unknown): void {
    console.error('[AppInit Network Service] KIP could not start', error);
    this.showStartupStep('KIP could not start: an unexpected error happened. Reload the page to try again.');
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
    // Nor for one who is still signed in, but for whom nothing opens: the provider would only bring them back.
    if (!refused && sso.enabled && sso.autoLogin && this.localConfig.signInExpected() && this.sso.autoSignIn(sso) === 'redirected') {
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
