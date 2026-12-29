/**
 * This Service handles app notifications sent by the Signal K server.
 */
import { DestroyRef, effect, inject, untracked, Service } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { PathValue } from '@signalk/server-api';
import { SignalKSubscriptionService } from '../signalk/signalk-subscription.service';
import { BehaviorSubject, filter, map, Observable } from 'rxjs';
import { ConfigService } from '../config/config.service';
import { ISoundLoop, SoundService, TSoundName } from '../platform/sound.service';
import { INotificationConfig } from '../interfaces/app-settings.interfaces';
import { DataService } from '../data/data.service';
import { isEqual } from 'lodash-es';
import { ISkMetadata, ISignalKNotification, States, Methods } from '../interfaces/signalk-interfaces';
import { IMeta, INotificationDelta } from '../interfaces/app-interfaces';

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
  /** The vessel it is about: `self` for this one, else its Signal K context. Two vessels may have the same path. */
  context: string;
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

@Service({ autoProvided: false })
export class NotificationsService {
  private readonly config = inject(ConfigService).settings.notificationConfig;
  private readonly sound = inject(SoundService);

  private static readonly ALARM_SEVERITIES: IAlarmSeverities = {
    normal: { sound: 0, visual: 0 },
    nominal: { sound: 0, visual: 0 },
    alert: { sound: 1, visual: 0 },
    warn: { sound: 2, visual: 1 },
    alarm: { sound: 3, visual: 2 },
    emergency: { sound: 4, visual: 2 },
  };

  private _notifications: INotification[] = [];
  private _notifications$ = new BehaviorSubject<INotification[]>([]);
  private _alarmsInfo$ = new BehaviorSubject<IAlarmInfo>({ audioSev: 0, visualSev: 0, alarmCount: 0, isMuted: false });

  /** The alarm sound playing, if any. */
  private _alarm: { track: number; loop: ISoundLoop } | null = null;
  private _isMuted = false;

  private _lastEmittedValue: IAlarmInfo | null = null;

  constructor() {
    const data = inject(DataService);
    // Turned off in the settings, what arrives is ignored.
    const enabled = (): boolean => !this.config().disableNotifications;
    data.getNotificationMsgObservable().pipe(filter(enabled), takeUntilDestroyed()).subscribe(msg => this.processNotificationDeltaMsg(msg));
    data.getNotificationMetaObservable().pipe(filter(enabled), takeUntilDestroyed()).subscribe(meta => this.processNotificationDeltaMeta(meta));
    effect(() => {
      const { disableNotifications } = this.config();
      untracked(() => {
        if (disableNotifications) this.forgetAll();
        // What counts, shows and sounds follows the settings.
        this.updateNotificationsState();
      });
    });
    const { subscription } = inject(SignalKSubscriptionService);
    effect(() => {
      if (subscription() === 'self') untracked(() => this.forgetOtherVessels());
    });
    inject(DestroyRef).onDestroy(() => this.playAlarm(1000));
  }

  /** Other vessels are no longer received: nothing would clear their notifications. */
  private forgetOtherVessels(): void {
    const own = this._notifications.filter(item => item.context === 'self');
    if (own.length === this._notifications.length) return;
    this._notifications = own;
    this.updateNotificationsState();
    this.emitNotifications();
  }

  private forgetAll(): void {
    this._notifications = [];
    this.emitNotifications();
  }

  private emitNotifications(): void {
    // Emit a new array reference so signal-based consumers (toSignal/computed/effect)
    // are notified even when we mutate the internal array in-place.
    this._notifications$.next([...this._notifications]);
  }

  /**
   * Stream of all known notification entries, one per vessel and Signal K path.
   *
   * Notes:
   * - The array may contain entries with only `meta` (no `value`) when a notification was deleted
   *   but metadata has been received.
   * - Consumers should treat emitted arrays/items as read-only.
   */
  public observeNotifications(): Observable<INotification[]> {
    return this._notifications$.asObservable();
  }

  private indexOf({ context, path }: { context: string; path: string }): number {
    return this._notifications.findIndex(item => item.context === context && item.path === path);
  }

  /** Sets the value of a notification; without one, it is cleared and its entry stays, for its meta. */
  private setValue({ context, path }: INotificationDelta, value: ISignalKNotification | undefined): void {
    const idx = this.indexOf({ context, path });
    if (idx >= 0) {
      this._notifications[idx] = { ...this._notifications[idx], value };
    } else {
      this._notifications.push({ context, path, value });
    }
    this.updateNotificationsState();
    this.emitNotifications();
  }

  private updateNotificationsState() {
    const { devices, sound } = this.config();
    let audioSev = 0;
    let visualSev = 0;
    let activeNotifications = 0;

    for (const alarm of this._notifications) {
      if (!alarm.value || !('method' in alarm.value) || alarm.value.method.length === 0) continue;

      if ((alarm.value['state'] === States.Normal && !devices.showNormalState) ||
          (alarm.value['state'] === States.Nominal && !devices.showNominalState)) {
        continue;
      }

      activeNotifications++;
      const { aSev, vSev } = this.getNotificationSeverity(alarm);
      audioSev = Math.max(audioSev, aSev);
      visualSev = Math.max(visualSev, vSev);
    }

    this.playAlarm(sound.disableSound ? 1000 : 1000 + audioSev);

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

  private processNotificationDeltaMsg(delta: INotificationDelta) {
    if (delta.path.startsWith("notifications.security")) return;

    const existing = this._notifications[this.indexOf(delta)] as INotification | undefined;
    if (delta.value === null) {
      if (existing?.value) this.setValue(delta, undefined);
      return;
    }
    if (!isNotificationValue(delta.value)) return;
    if (!existing?.value || hasChanged(existing.value, delta.value)) this.setValue(delta, delta.value);
  }

  private processNotificationDeltaMeta({ context, path, meta }: IMeta) {
    const idx = this.indexOf({ context, path });
    if (idx >= 0) {
      this._notifications[idx] = { ...this._notifications[idx], meta };
    } else {
      this._notifications.push({ context, path, meta });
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
        (muteKey ? this.config().sound[muteKey] : false) ||
        this._isMuted) {
      aSev = 0;
    }
    if (!message.value['method'].includes(Methods.Visual)) {
      vSev = 0;
    }

    return { aSev, vSev };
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
}

/** A notification value carries `state` and `method`; anything else on a notification path is ignored. */
function isNotificationValue(value: PathValue['value']): value is PathValue['value'] & ISignalKNotification {
  return typeof value === 'object' && value !== null && 'state' in value && 'method' in value;
}

/** What the panel shows or acts on changed; the timestamp alone does not count. */
function hasChanged(previous: ISignalKNotification, next: ISignalKNotification): boolean {
  return previous.state !== next.state ||
    previous.message !== next.message ||
    previous.location !== next.location ||
    previous.id !== next.id ||
    !isEqual(previous.method, next.method) ||
    !isEqual(previous.status, next.status);
}
