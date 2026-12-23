import { effect, inject, untracked, Service } from '@angular/core';
import { ConfigService } from '../config/config.service';
import { LocalConfigService } from '../config/local-config.service';
import { DashboardService, Dashboard } from './dashboard.service';
import { DataService } from '../data/data.service';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { finalize, map, pairwise, switchMap } from 'rxjs';
import { SignalkRequestsService } from '../signalk/signalk-requests.service';
import { AuthenticationService } from '../session/authentication.service';

/**
 * Lightweight dashboard descriptor shared to remote displays.
 *
 * This removes heavy widget configuration payload from `Dashboard` before
 * publishing over Signal K remote control paths.
 *
 * @example
 * ```ts
 * const item: DashboardListItem = { id: 'dash-1', name: 'Nav', icon: 'sailing' } as DashboardListItem;
 * ```
 */
export type DashboardListItem = Omit<Dashboard, 'configuration'>;

/**
 * Payload published to a remote display describing available dashboards.
 *
 * @example
 * ```ts
 * const payload: IScreensPayload = {
 *   displayName: 'Helm Port',
 *   screens: [{ id: 'dash-1', name: 'Navigation', icon: 'sailing' } as DashboardListItem]
 * };
 * ```
 */
export interface IScreensPayload {
  /** Friendly display name shown to controllers. */
  displayName: string;
  /** Selectable dashboard list for the target display. */
  screens: DashboardListItem[];
}

interface IRemoteDisplayCommand {
  displayId: string;
  display: IScreensPayload | null;
}

interface IRemoteScreenCommand {
  displayId: string;
  screenIdx: number | null;
}

@Service({ autoProvided: false })
export class RemoteDashboardsService {
  private readonly COMMAND_SET_DISPLAY_PATH = 'self.kip.remote.setDisplay';
  private readonly COMMAND_SET_SCREEN_INDEX_PATH = 'self.kip.remote.setScreenIndex';
  private readonly COMMAND_REQUEST_ACTIVE_SCREEN_PATH = 'self.kip.remote.requestActiveScreen';

  private readonly settings = inject(ConfigService).settings;
  private readonly dashboard = inject(DashboardService);
  private readonly data = inject(DataService);
  private readonly requests = inject(SignalkRequestsService);
  private readonly auth = inject(AuthenticationService);

  /** This display's id; a reset of its connection gives it a new one. */
  private readonly kipId = inject(LocalConfigService).kipUUID;

  private readonly displayName = this.settings.instanceName;
  private readonly isRemoteControl = this.settings.isRemoteControl;
  /** A remote display's request to show another dashboard, read under this display's id. */
  private readonly changeDashboardTo = toSignal(toObservable(this.kipId).pipe(
    map(id => `self.displays.${id}.activeScreen`),
    switchMap(path => this.data.subscribePath(path, 'default').pipe(finalize(() => this.data.unsubscribePath(path, 'default'))))
  ));
  private previousIsRemoteControl = false;

  constructor() {
    // Clear all remote paths on service initialization
    this.clearDisplayOnRemote(untracked(this.kipId));
    console.log('[Remote Dashboards] Cleaning paths on server');

    // A reset of the connection gives this display a new id: the old one leaves the server (the effect below shares
    // the new one).
    toObservable(this.kipId)
      .pipe(pairwise(), takeUntilDestroyed())
      .subscribe(([previousId]) => this.clearDisplayOnRemote(previousId));

    // Share dashboards configuration when Remote Control is toggled, or when the display name or id changes
    effect(() => {
      const isRemoteControl = this.isRemoteControl();
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const displayName = this.displayName();
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const id = this.kipId();

      untracked(() => {
        if (!isRemoteControl && !this.previousIsRemoteControl) return;
        this.previousIsRemoteControl = !!isRemoteControl;
        let screensPayload: IScreensPayload | null = null;
        if (!isRemoteControl) {
          // Clear displayName and screens on the server
          screensPayload = null;
          this.clearActiveDashboardOnServer();
        } else {
          screensPayload = this.getScreensPayload(this.dashboard.dashboards());
          const activeDashboard = this.dashboard.activeDashboard()
          if (activeDashboard !== null) {
            this.setActiveDashboardOnRemote(this.kipId(), this.dashboard.activeDashboard())
          }
        }

        this.shareScreens(screensPayload);
      });
    });

    // Push dashboard configuration to remote
    effect(() => {
      const dashboards = this.dashboard.dashboards();

      untracked(() => {
        if (!this.isRemoteControl()) return;
        const screensPayload = this.getScreensPayload(dashboards);
        this.shareScreens(screensPayload);
      });
    });

    // Push active dashboard to remote
    effect(() => {
      const activeIdx = this.dashboard.activeDashboard();

      untracked(() => {
        if (!this.isRemoteControl()) return;
        if (activeIdx === null) return;

        this.setActiveDashboardOnRemote(this.kipId(), activeIdx)
        console.log(`[Remote Dashboards] Sent new dashboard highlight index ${activeIdx} to server.`);
      });
    });

    // Change active dashboard based on remote updates
    effect(() => {
      const changeTo = this.changeDashboardTo();

      untracked(() => {
        if (!this.isRemoteControl()) return;
        if (!changeTo) return;
        if (changeTo.data.value == null) return;
        const idx = Number(changeTo.data.value);
        if (!isNaN(idx) && idx >= 0 && idx < this.dashboard.dashboards().length) {
          if (this.dashboard.activeDashboard() !== idx) {
            this.dashboard.navigateTo(idx);
            console.log(`[Remote Dashboards] Executed remote request to change active dashboard to: ${idx}`);
          }
        }
      });
    });
  }

  /** Clears what a display id published: its active dashboard, its dashboards and any request to change them. */
  private clearDisplayOnRemote(kipId: string): void {
    this.setActiveDashboardOnRemote(kipId, null);
    this.setScreensOnRemote(kipId, null);
    this.requestActiveScreen(kipId, null);
  }

  private clearActiveDashboardOnServer() {
    this.setActiveDashboardOnRemote(this.kipId(), null)
    console.log('[Remote Dashboards] Disabled: Cleared active dashboard on server');
  }

  private getScreensPayload(dashboards: Dashboard[]): IScreensPayload {
    const displayName = this.displayName() ?? 'Unknown Display Name';
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const dashboardListItems: DashboardListItem[] = dashboards.map(({ configuration, ...rest }) => rest);
    return { displayName: displayName, screens: dashboardListItems };
  }

  private shareScreens(screens: IScreensPayload | null): void {
    this.setScreensOnRemote(this.kipId(), screens)
    console.log('[Remote Dashboards] Sending dashboard configurations to server.');
  }

  /**
   * Publishes the current active dashboard index for a target display.
   *
   * @param kipId Target display UUID.
   * @param screenIdx Zero-based active dashboard index, or `null` to clear.
   * @returns `void`.
   *
   * @example
   * ```ts
   * remoteDashboards.setActiveDashboardOnRemote('881d9185-426e-4dc3-bb95-ed58b81392c1', 2);
   * ```
   */
  public setActiveDashboardOnRemote(kipId: string, screenIdx: number | null): void {
    const payload: IRemoteScreenCommand = { displayId: kipId, screenIdx };
    this.publish(this.COMMAND_SET_SCREEN_INDEX_PATH, payload, 'Error sharing active dashboard');
  }

  /**
   * Publishes dashboard catalog metadata to a target display.
   *
   * @param kipId Target display UUID.
   * @param screensPayload Remote display payload, or `null` to clear published value.
   * @returns `void`.
   *
   * @example
   * ```ts
   * remoteDashboards.setScreensOnRemote('881d9185-426e-4dc3-bb95-ed58b81392c1', {
   *   displayName: 'Helm Starboard',
   *   screens: []
   * });
   * ```
   */
  public setScreensOnRemote(kipId: string, screensPayload: IScreensPayload | null): void {
    const payload: IRemoteDisplayCommand = {
      displayId: kipId,
      display: screensPayload === null ? null : { ...screensPayload }
    };
    this.publish(this.COMMAND_SET_DISPLAY_PATH, payload, 'Error sharing screen configuration');
  }

  /**
   * Asks a display to show another of its dashboards.
   *
   * @param kipId Target display UUID.
   * @param screenIdx Requested dashboard index, or `null` to clear the request.
   * @param errorLabel For a request of the user: starts the message shown if the server refuses it.
   * @returns The request's id, or `null` when nothing was sent: the session may not change data, or the request was
   * not accepted.
   *
   * @example
   * ```ts
   * remoteDashboards.requestActiveScreen('881d9185-426e-4dc3-bb95-ed58b81392c1', 1);
   * ```
   */
  public requestActiveScreen(kipId: string, screenIdx: number | null, errorLabel?: string): string | null {
    const payload: IRemoteScreenCommand = { displayId: kipId, screenIdx };
    return this.publish(this.COMMAND_REQUEST_ACTIVE_SCREEN_PATH, payload, 'Error requesting another active dashboard', errorLabel);
  }

  /**
   * Sends a remote control command to the server. A session that may not change data (read only, or
   * not signed in) sends nothing: the server would refuse it. Returns the request's id, or `null` when nothing
   * was sent.
   */
  private publish(path: string, payload: unknown, failure: string, errorLabel?: string): string | null {
    if (!this.auth.canWrite()) return null;
    const requestId = this.requests.putRequest(path, payload, this.kipId(), errorLabel);
    if (!requestId) {
      console.error(`[Remote Dashboards] ${failure}: request was not accepted`);
    }
    return requestId;
  }
}
