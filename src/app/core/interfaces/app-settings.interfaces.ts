import { IDatasetServiceDatasetConfig } from '../services/dataset-stream.service';
import { IUnitDefaults } from '../services/units.service';
import { Dashboard } from './../services/dashboard.service';

export interface IConnectionConfig {
  configVersion: number;
  kipUUID: string;
  signalKSubscribeAll: boolean;
  /**
   * A user signs in on this device: with no session, KIP opens the sign-in page. False once the user
   * chose to continue without signing in. (The name is the one KIP 4 reads.)
   */
  useSharedConfig: boolean;
  sharedConfigName: string;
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

export interface IAppConfig {
  configVersion: number;
  autoNightMode: boolean;
  redNightMode: boolean;
  nightModeBrightness: number;
  isRemoteControl: boolean;
  instanceName: string;
  dataSets: IDatasetServiceDatasetConfig[];
  unitDefaults: IUnitDefaults;
  notificationConfig: INotificationConfig;
  splitShellEnabled?: boolean;
  splitShellSide?: 'left' | 'right';
  splitShellSwipeDisabled?: boolean;
  splitShellWidth?: number;
  widgetHistoryDisabled?: boolean;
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

