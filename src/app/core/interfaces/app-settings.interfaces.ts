import { IDatasetServiceDatasetConfig } from '../services/dataset-stream.service';
import { IUnitDefaults } from '../services/units.service';
import { Dashboard } from './../services/dashboard.service';

/** What KIP keeps in this browser to start: who this display is and how it connects. */
export interface IConnectionConfig {
  configVersion: number;
  /** This display's id: remote control, and the client id of its device access token. */
  kipUUID: string;
  /** The WebSocket leaves out remote sources (AIS, DSC targets): only this vessel's data. */
  unsubscribeRemoteSources: boolean;
  /**
   * A user signs in on this device: with no session, KIP opens the sign-in page. False once the user
   * chose to continue without signing in, or signed out.
   */
  signInExpected: boolean;
}
export interface IConfig {
  app: IAppConfig | null;
  theme: IThemeConfig | null;
  dashboards: Dashboard[];
}

/** Size of the widget titles: the same in all widgets, or a share of each tile (`proportional`). */
export const WIDGET_TITLE_SIZES = ['small', 'medium', 'large', 'proportional'] as const;
export type WidgetTitleSize = typeof WIDGET_TITLE_SIZES[number];
export const DEFAULT_WIDGET_TITLE_SIZE: WidgetTitleSize = 'medium';

/** Where a display reads widget history (`IAppConfig.historyProvider`). */
export type THistoryProviderChoice = 'kip' | 'default';

export interface IAppConfig {
  configVersion: number;
  autoNightMode: boolean;
  redNightMode: boolean;
  nightModeBrightness: number;
  isRemoteControl: boolean;
  instanceName: string;
  /** Read only from configurations of version 11 and before, to upgrade them: datasets now follow the widgets. */
  dataSets?: IDatasetServiceDatasetConfig[];
  unitDefaults: IUnitDefaults;
  notificationConfig: INotificationConfig;
  splitShellEnabled?: boolean;
  splitShellSide?: 'left' | 'right';
  splitShellSwipeDisabled?: boolean;
  splitShellWidth?: number;
  widgetHistoryDisabled?: boolean;
  /**
   * Where this display reads widget history: the KIP plugin's provider (`kip`), or the server's default provider
   * (`default`). Not set means `kip`.
   */
  historyProvider?: THistoryProviderChoice;
  /** Not set means false: KIP keeps the screen on by itself on phones, tablets and as an installed app. */
  wakeLockDisabled?: boolean;
  /** Not set until the user chooses: the titles then have DEFAULT_WIDGET_TITLE_SIZE. */
  widgetTitleSize?: WidgetTitleSize;
}

export interface IThemeConfig {
  themeName: string;
}

export interface DashboardConfig {
  dashboards: Dashboard[];
}

export interface INotificationConfig {
  disableNotifications: boolean;
  menuGrouping: boolean;
  security: {
    disableSecurity: boolean;
  },
  devices: {
    disableDevices: boolean;
    showNormalState: boolean;
    showNominalState: boolean;
  },
  sound: {
    disableSound: boolean;
    /** Mutes the app sounds: toasts, connection chimes and widget beeps. A missing value counts as false. */
    muteApp?: boolean;
    muteNormal: boolean;
    muteNominal: boolean;
    muteWarn: boolean;
    muteAlert: boolean;
    muteAlarm: boolean;
    muteEmergency: boolean;
  },
}

