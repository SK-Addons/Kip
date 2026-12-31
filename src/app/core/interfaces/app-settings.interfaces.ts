import type { IDatasetServiceDatasetConfig } from '../history/dataset-stream.service';
import type { IUnitDefaults } from '../data/units.service';
import type { Dashboard } from '../dashboard/dashboard.service';

/** What KIP keeps in this browser to start: who this display is and how it connects. */
export interface IConnectionConfig {
  configVersion: number;
  /** This device's id: remote control, and the client id of its device access token. */
  kipUUID: string;
  /** The WebSocket leaves out remote sources (AIS, DSC targets): only this vessel's data. */
  unsubscribeRemoteSources: boolean;
  /**
   * A user signs in on this device: with no session, KIP opens the sign-in page. False once the user
   * chose to continue without signing in, or signed out.
   */
  signInExpected: boolean;
  /** The name of this device: Remote Control lists it by it, and its device access request names it (D20). */
  deviceName: string;
  /** Other KIP devices may view and control this one (Remote Control); it needs the device's name. */
  remoteControl: boolean;
  /** The last session used the light theme: the startup screen of index.html follows it. Absent until a session starts. */
  lightTheme?: boolean;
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
  /** Written by KIP 4 and before: the upgrade moves them to the device that upgrades (D20). */
  isRemoteControl?: boolean;
  /** Written by KIP 4 and before: the upgrade moves them to the device that upgrades (D20). */
  instanceName?: string;
  /** Read only from configurations of version 11 and before, to upgrade them: datasets now follow the widgets. */
  dataSets?: IDatasetServiceDatasetConfig[];
  unitDefaults: IUnitDefaults;
  notificationConfig: INotificationConfig;
  splitShellEnabled?: boolean;
  splitShellSide?: 'left' | 'right';
  splitShellSwipeDisabled?: boolean;
  singleKeyShortcuts?: boolean;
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

/** The emergencies, the notifications and KIP's own sounds are three subjects: none of these settings acts on another one. */
export interface INotificationConfig {
  /** No notification shows or sounds. The emergencies still do. */
  disableNotifications: boolean;
  /** No emergency shows or sounds. */
  disableEmergencies: boolean;
  sound: {
    /** Mutes the app sounds: toasts, connection chimes and widget beeps. */
    muteApp: boolean;
    muteAlert: boolean;
    muteWarn: boolean;
    muteAlarm: boolean;
    muteEmergency: boolean;
  };
}

