import { effect, inject, untracked, Service } from '@angular/core';
import { LocalConfigService } from '../config/local-config.service';
import { ConfigService } from '../config/config.service';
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

  private readonly dashboard = inject(DashboardService);
  private readonly data = inject(DataService);
  private readonly requests = inject(SignalkRequestsService);
  private readonly auth = inject(AuthenticationService);

  private readonly localConfig = inject(LocalConfigService);
  /** A template being edited is not this device's: Remote Control keeps to the profile (CF-A1). */
  private readonly editingTemplate = inject(ConfigService).editing;
  /** This device's id; a reset of its connection gives it a new one. */
  private readonly kipId = this.localConfig.kipUUID;
  /** This device's name and Remote Control: its own, not its user's (D20). */
  private readonly displayName = this.localConfig.deviceName;
  private readonly isRemoteControl = this.localConfig.remoteControl;
  /** A remote display's request to show another dashboard, read under this display's id. */
  private readonly changeDashboardTo = toSignal(toObservable(this.kipId).pipe(
    map(id => `self.displays.${id}.activeScreen`),
    switchMap(path => this.data.subscribePath(path, 'default').pipe(finalize(() => this.data.unsubscribePath(path, 'default'))))
  ));

  constructor() {
    // Clear all remote paths on service initialization
    this.clearDisplayOnRemote(untracked(this.kipId));
    console.log('[Remote Dashboards] Cleaning paths on server');

    // A reset of the connection gives this display a new id: the old one leaves the server (the effect below shares
    // the new one).
    toObservable(this.kipId)
      .pipe(pairwise(), takeUntilDestroyed())
      .subscribe(([previousId]) => this.clearDisplayOnRemote(previousId));

    // While Remote Control is on, the server knows this display's name and dashboards...
    let shared = false;
    effect(() => {
      const id = this.kipId();
      if (this.editingTemplate()) return;
      const screens = this.isRemoteControl() ? this.getScreensPayload(this.dashboard.dashboards()) : null;
      if (!screens && !shared) return;
      shared = !!screens;
      untracked(() => {
        // Turned off: the active dashboard goes too.
        if (!screens) this.setActiveDashboardOnRemote(id, null);
        this.setScreensOnRemote(id, screens);
        console.log(`[Remote Dashboards] ${screens ? 'Sent the dashboards to' : 'Cleared the dashboards on'} the server.`);
      });
    });

    // ...and the one it shows.
    effect(() => {
      const id = this.kipId();
      const activeIdx = this.dashboard.activeDashboard();
      if (!this.isRemoteControl() || activeIdx === null || this.editingTemplate()) return;
      untracked(() => this.setActiveDashboardOnRemote(id, activeIdx));
      console.log(`[Remote Dashboards] Sent new dashboard highlight index ${activeIdx} to server.`);
    });

    // Change active dashboard based on remote updates
    effect(() => {
      const changeTo = this.changeDashboardTo();

      untracked(() => {
        if (!this.isRemoteControl() || this.editingTemplate()) return;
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

  private getScreensPayload(dashboards: Dashboard[]): IScreensPayload {
    const displayName = this.displayName() || 'Unknown Device Name';
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const dashboardListItems: DashboardListItem[] = dashboards.map(({ configuration, ...rest }) => rest);
    return { displayName: displayName, screens: dashboardListItems };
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
