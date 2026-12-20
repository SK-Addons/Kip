/**
 * This Service handles app notifications sent by the Signal K server.
 */
import { Injectable, OnDestroy, inject } from '@angular/core';
import type { PathValue } from '@signalk/server-api';
import { BehaviorSubject, map, Observable, Subscription } from 'rxjs';
import { SettingsService } from "./settings.service";
import { ISoundLoop, SoundService, TSoundName } from './sound.service';
import { INotificationConfig } from '../interfaces/app-settings.interfaces';
import { DefaultNotificationConfig } from '../../../default-config/config.blank.notification.const';
import { SignalkRequestsService } from './signalk-requests.service';
import { DataService } from './data.service';
import { isEqual } from 'lodash-es';
import { UUID } from '../utils/uuid.util';
import { TMethod, ISkMetadata, ISignalKNotification, States, Methods } from '../interfaces/signalk-interfaces';
import { IMeta } from '../interfaces/app-interfaces';

/** The looping sound of each alarm track. Track 1000 is silence. */
const alarmTrack: Record<number, TSoundName> = {
  1001: 'alert',
  1002: 'warn',
  1003: 'alarm',
  1004: 'emergency',
};

type SoundMuteKey = keyof INotificationConfig['sound'];
const stateToMuteKey: Record<States, SoundMuteKey> = {
  [States.Normal]: 'muteNormal',
  [States.Nominal]: 'muteNominal',
  [States.Alert]: 'muteAlert',
  [States.Warn]: 'muteWarn',
  [States.Alarm]: 'muteAlarm',
  [States.Emergency]: 'muteEmergency',
};

export interface INotification {
  path: string;
  value?: ISignalKNotification;
  meta?: ISkMetadata;
}

export interface IAlarmInfo {
  audioSev: number;
  visualSev: number;
  alarmCount: number;
  isMuted: boolean;
}

export interface INotificationInfo extends IAlarmInfo {
  isWarn: boolean;
  isAlarmEmergency: boolean;
}

interface ISeverityLevel {
  sound: number;
  visual: number;
}
type IAlarmSeverities = Record<string, ISeverityLevel>;

@Injectable({ providedIn: 'root' })
export class NotificationsService implements OnDestroy {
  private settings = inject(SettingsService);
  private readonly sound = inject(SoundService);
  private data = inject(DataService);
  private requests = inject(SignalkRequestsService);

  private static readonly ALARM_SEVERITIES: IAlarmSeverities = {
    normal: { sound: 0, visual: 0 },
    nominal: { sound: 0, visual: 0 },
    alert: { sound: 1, visual: 0 },
    warn: { sound: 2, visual: 1 },
    alarm: { sound: 3, visual: 2 },
    emergency: { sound: 4, visual: 2 },
  };

  private _notificationSettingsSubscription: Subscription | null = null;
  private _notificationDataStreamSubscription: Subscription | null = null;
  private _notificationMetaStreamSubscription: Subscription | null = null;
  private _resetServiceSubscription: Subscription | null = null;

  private _notificationConfig: INotificationConfig = DefaultNotificationConfig;
  private _notificationConfig$ = new BehaviorSubject<INotificationConfig>(DefaultNotificationConfig);

  private _notifications: INotification[] = [];
  private _notifications$ = new BehaviorSubject<INotification[]>([]);
  private _alarmsInfo$ = new BehaviorSubject<IAlarmInfo>({ audioSev: 0, visualSev: 0, alarmCount: 0, isMuted: false });

  /** The alarm sound playing, if any. */
  private _alarm: { track: number; loop: ISoundLoop } | null = null;
  private _isMuted = false;

  private _lastEmittedValue: IAlarmInfo | null = null;

  constructor() {
    this._notificationSettingsSubscription = this.settings.getNotificationServiceConfigAsO()
      .subscribe((config: INotificationConfig) => {
        this._notificationConfig = config;
        this.reset();
        this._notificationConfig$.next(config);
        if (this._notificationConfig.disableNotifications && !this._notificationDataStreamSubscription?.closed) {
          this.stopNotificationStream();
        }
        if (!this._notificationConfig.disableNotifications &&
          (this._notificationDataStreamSubscription === null || this._notificationDataStreamSubscription?.closed)) {
          this.startNotificationStream();
        }
        if (this._notificationConfig.sound.disableSound) {
          this.playAlarm(1000);
        } else {
          this.updateNotificationsState();
        }
      });

    this._resetServiceSubscription = this.data.isResetService().subscribe(reset => {
      if (reset) this.reset();
    });
  }

  private startNotificationStream() {
    this._notificationDataStreamSubscription = this.data.getNotificationMsgObservable()
      .subscribe((msg: PathValue) => this.processNotificationDeltaMsg(msg));

    this._notificationMetaStreamSubscription = this.data.getNotificationMetaObservable()
      .subscribe((meta: IMeta) => this.processNotificationDeltaMeta(meta));
  }

  private stopNotificationStream() {
    this._notificationDataStreamSubscription?.unsubscribe();
    this._notificationMetaStreamSubscription?.unsubscribe();
    this.reset();
  }

  private reset() {
    if (this._notificationConfig.disableNotifications) {
      this._notifications = [];
      this._notifications$.next([]);
    }
    this.updateNotificationsState();
  }

  private emitNotifications(): void {
    // Emit a new array reference so signal-based consumers (toSignal/computed/effect)
    // are notified even when we mutate the internal array in-place.
    this._notifications$.next([...this._notifications]);
  }

  /**
   * Stream of all known notification entries keyed by Signal K path.
   *
   * Notes:
   * - The array may contain entries with only `meta` (no `value`) when a notification was deleted
   *   but metadata has been received.
   * - Consumers should treat emitted arrays/items as read-only.
   */
  public observeNotifications(): Observable<INotification[]> {
    return this._notifications$.asObservable();
  }

  private addValue(path: string, value: ISignalKNotification) {
    this._notifications.push({ path, value });
    this.updateNotificationsState();
    this.emitNotifications();
  }

  private updateValue(path: string, value: ISignalKNotification) {
    const idx = this._notifications.findIndex(item => item.path == path);
    if (idx >= 0) {
      const prev = this._notifications[idx];
      this._notifications[idx] = { ...prev, value: { ...value } };
      this.updateNotificationsState();
      this.emitNotifications();
    } else {
      console.log("[Notification Service] Update path not found for: " + path);
    }
  }

  private deleteValue(path: string): void {
    const idx = this._notifications.findIndex(n => n.path == path);
    if (idx >= 0) {
      const prev = this._notifications[idx];
      // Keep the notification entry (and any meta) but remove its live value.
      this._notifications[idx] = { ...prev, value: undefined };
      this.updateNotificationsState();
      this.emitNotifications();
    } else {
      console.log("[Notification Service] Notification to delete not found for: " + path);
    }
  }

  private updateNotificationsState() {
    let audioSev = 0;
    let visualSev = 0;
    let activeNotifications = 0;

    for (const alarm of this._notifications) {
      if (!alarm.value || !('method' in alarm.value) || alarm.value.method.length === 0) continue;

      if ((alarm.value['state'] === States.Normal && !this._notificationConfig.devices.showNormalState) ||
          (alarm.value['state'] === States.Nominal && !this._notificationConfig.devices.showNominalState)) {
        continue;
      }

      activeNotifications++;
      const { aSev, vSev } = this.getNotificationSeverity(alarm);
      audioSev = Math.max(audioSev, aSev);
      visualSev = Math.max(visualSev, vSev);
    }

    if (!this._notificationConfig.sound.disableSound) {
      this.playAlarm(1000 + audioSev);
    }

    const newValue: IAlarmInfo = {
      audioSev,
      visualSev,
      alarmCount: activeNotifications,
      isMuted: this._isMuted
    };

    if (!isEqual(newValue, this._lastEmittedValue)) {
      this._alarmsInfo$.next(newValue);
      this._lastEmittedValue = newValue;
    }
  }

  private processNotificationDeltaMsg(delta: PathValue) {
    if (delta.path.startsWith("notifications.security")) return;

    if (delta.value === null) {
      this.deleteValue(delta.path);
      return;
    }
    if (!isNotificationValue(delta.value)) return;

    const value = delta.value;
    const existing = this._notifications.find(i => i.path == delta.path);
    if (existing) {
      if (!existing.value ||
          existing.value.state !== value.state ||
          existing.value.message !== value.message ||
          !isEqual(existing.value.method, value.method)) {
        this.updateValue(delta.path, value);
      }
    } else {
      this.addValue(delta.path, value);
    }
  }

  private processNotificationDeltaMeta(metaDelta: IMeta) {
    const idx = this._notifications.findIndex(i => i.path == metaDelta.path);
    if (idx >= 0) {
      const prev = this._notifications[idx];
      this._notifications[idx] = { ...prev, meta: metaDelta.meta };
    } else {
      this._notifications.push({ path: metaDelta.path, meta: metaDelta.meta });
    }
    this.emitNotifications();
  }

  private getNotificationSeverity(message: INotification): { aSev: number; vSev: number } {
    if (!message.value) {
      return { aSev: 0, vSev: 0 };
    }

    const state = message.value['state'];
    const severity = NotificationsService.ALARM_SEVERITIES[state];
    if (!severity) {
      console.log("[Notification Service] Unknown Notification State\n" + JSON.stringify(message));
      return { aSev: 0, vSev: 0 };
    }

    let aSev = severity.sound;
    let vSev = severity.visual;

    const muteKey = stateToMuteKey[state as States];
    if (!message.value['method'].includes(Methods.Sound) ||
        (muteKey ? this._notificationConfig.sound[muteKey] : false) ||
        this._isMuted) {
      aSev = 0;
    }
    if (!message.value['method'].includes(Methods.Visual)) {
      vSev = 0;
    }

    return { aSev, vSev };
  }

  /**
   * Sends a Signal K PUT to update the notification method(s) for the given notification path.
   *
   * The method array typically contains `Methods.Sound` and/or `Methods.Visual`.
   *
   * @param path Notification base path (e.g. `notifications.xxx.yyy`).
   * @param method Method list to apply.
   */
  public setSkMethod(path: string, method: TMethod[]) {
    this.requests.putRequest(`${path}.method`, method, UUID.create());
  }

  /**
   * Sends a Signal K PUT to update the notification state for the given notification path.
   *
   * @param path Notification base path (e.g. `notifications.xxx.yyy`).
   * @param state Signal K state string (see `States`).
   */
  public setSkState(path: string, state: string) {
    this.requests.putRequest(`${path}.state`, state, UUID.create());
  }

  /**
   * Stream of aggregated alarm info used by the UI for badges/visual state.
   *
   * Derived from the current notifications list, user settings, and mute state.
   */
  public observerNotificationsInfo(): Observable<INotificationInfo> {
    return this._alarmsInfo$.pipe(
      map((info: IAlarmInfo) => {
        let isWarn = false;
        let isAlarmEmergency = false;
        switch (info.visualSev) {
          case 1: isWarn = true; break;
          case 2: isAlarmEmergency = true; break;
        }
        return { ...info, isWarn, isAlarmEmergency } as INotificationInfo;
      })
    );
  }

  /**
   * Mutes/unmutes the currently playing alarm sound (if any).
   *
   * Also updates the emitted alarm summary (`isMuted`) and may influence computed audio severity.
   */
  mutePlayer(state: boolean) {
    this._alarm?.loop.setMuted(state);
    this._isMuted = state;
    this.updateNotificationsState();
  }

  /**
   * Switches the active looping alarm track. When the browser holds the sound back, it starts at the user's next touch.
   *
   * Track ids map to: 1000=stop/silent, 1001=alert, 1002=warn, 1003=alarm, 1004=emergency.
   */
  playAlarm(trackId: number) {
    if ((this._alarm?.track ?? 1000) === trackId) return;
    this._alarm?.loop.stop();
    this._alarm = null;

    const name = alarmTrack[trackId];
    if (!name) {
      if (trackId !== 1000) console.warn('[Notification Service] Unknown track id', trackId);
      return;
    }
    const loop = this.sound.loop(name);
    loop.setMuted(this._isMuted);
    this._alarm = { track: trackId, loop };
  }

  /**
   * Stream of the current notification configuration used by this service.
   * Emits whenever settings are changed.
   */
  public observeNotificationConfiguration(): Observable<INotificationConfig> {
    return this._notificationConfig$.asObservable();
  }

  ngOnDestroy(): void {
    this._notificationSettingsSubscription?.unsubscribe();
    this._resetServiceSubscription?.unsubscribe();
    this._notificationDataStreamSubscription?.unsubscribe();
    this._notificationMetaStreamSubscription?.unsubscribe();

    this._notificationConfig$.complete();
    this._notifications$.complete();
    this._alarmsInfo$.complete();

    this.playAlarm(1000);
  }
}

/** A notification value carries `state` and `method`; anything else on a notification path is ignored. */
function isNotificationValue(value: PathValue['value']): value is PathValue['value'] & ISignalKNotification {
  return typeof value === 'object' && value !== null && 'state' in value && 'method' in value;
}
