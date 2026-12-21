import { IConfig ,IAppConfig, IConnectionConfig, IThemeConfig } from "../app/core/interfaces/app-settings.interfaces"
import { DefaultNotificationConfig } from './config.blank.notification.const';
import { DefaultUnitsConfig } from "./config.blank.units.const";
import { UUID } from "../app/core/utils/uuid.util";

export const DefaultAppConfig: IAppConfig = {
  "configVersion": 13,
  "autoNightMode": false,
  "redNightMode": false,
  "nightModeBrightness": 0.27,
  "isRemoteControl": false,
  "instanceName": "",
  "dataSets": [],
  "unitDefaults": DefaultUnitsConfig,
  "notificationConfig": DefaultNotificationConfig,
  "splitShellEnabled": true,
  "splitShellSide": "left",
  "splitShellSwipeDisabled": false,
  "wakeLockDisabled": false,
  "splitShellWidth": 0.5,
  "widgetTitleSize": "medium"
}

export const DefaultThemeConfig: IThemeConfig = {
  "themeName": ""
}

export const defaultConfig: IConfig = {
  "app": DefaultAppConfig,
  "theme": DefaultThemeConfig,
  "dashboards": []
}

export const DefaultConnectionConfig: IConnectionConfig = {
  "configVersion": 13,
  "kipUUID": UUID.create(),
  "unsubscribeRemoteSources": false,
  "signInExpected": true
}
