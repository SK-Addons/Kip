/**
 * This Service handles app notifications sent by the Signal K server.
 */
import { computed, DestroyRef, effect, inject, Service, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { PathValue } from '@signalk/server-api';
import { SignalKSubscriptionService } from '../signalk/signalk-subscription.service';
import { filter } from 'rxjs';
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

/** The `$source` of the notifications Signal K raises itself, from the zones of a path. */
const ZONES_SOURCE = 'self.notificationhandler';

export interface INotification {
  /** The vessel it is about: `self` for this one, else its Signal K context. Two vessels may have the same path. */
  context: string;
  path: string;
  value?: ISignalKNotification;
  /** When it was raised, else when it came to its present state. Set with `value`. */
  since?: string;
  /** Whether a zone of its path raised it. Set with `value`. */
  fromZone?: boolean;
  meta?: ISkMetadata;
}

/** What the active notifications amount to, for the badge and the sound: this vessel's, and the emergencies of the others. */
export interface INotificationInfo {
  /** The loudest level that sounds, from 0 (none) to 4 (emergency). */
  audioSev: number;
  /** The most severe level that shows, from 0 to 2. */
  visualSev: number;
  alarmCount: number;
  isWarn: boolean;
  isAlarmEmergency: boolean;
}

interface ISeverityLevel {
  sound: number;
  visual: number;
}
type IAlarmSeverities = Record<string, ISeverityLevel>;

/**
 * The notifications of the session, and the alarm sound they ask for. Deltas arrive one by one from `DataService`; what
 * they leave is in signals, which the settings change too.
 *
 * @example const count = inject(NotificationsService).info().alarmCount;
 */
@Service({ autoProvided: false })
export class NotificationsService {
  private readonly config = inject(ConfigService).settings.notificationConfig;
  private readonly sound = inject(SoundService);
  private readonly data = inject(DataService);

  private static readonly ALARM_SEVERITIES: IAlarmSeverities = {
    normal: { sound: 0, visual: 0 },
    nominal: { sound: 0, visual: 0 },
    alert: { sound: 1, visual: 0 },
    warn: { sound: 2, visual: 1 },
    alarm: { sound: 3, visual: 2 },
    emergency: { sound: 4, visual: 2 },
  };

  private readonly _notifications = signal<INotification[]>([]);
  /**
   * All known notifications, one per vessel and Signal K path; replaced at each change, never changed in place. One that
   * was cleared stays without `value`, and one of which only the metadata came has none yet.
   */
  public readonly notifications = this._notifications.asReadonly();
  /** Grows when the metadata of a zone's path changes: `DataService` keeps the metadata, without a signal. */
  private readonly zonesMeta = signal(0);
  /** Those that call the user, by a card or a sound. */
  private readonly alerts = computed(() => {
    this.zonesMeta();
    return this._notifications().filter(item => !!item.value?.method?.length && !this.onlyColours(item));
  });
  /**
   * The notifications to show in the panel, those of other vessels too: their method has `visual`, and the settings show
   * their state. A zone whose level has no method in the metadata only colours the gauges: it is not here.
   */
  public readonly shown = computed(() => this.alerts().filter(({ value }) => {
    const { showNormalState, showNominalState } = this.config().devices;
    if (!value?.state || (value.state === States.Normal && !showNormalState) || (value.state === States.Nominal && !showNominalState)) return false;
    return value.method.includes(Methods.Visual);
  }), { equal: isEqual });
  private readonly muted = signal(false);
  /** How many notifications are active and how severe they are, as the settings and the mute say. */
  public readonly info = computed(() => this.infoOf(), { equal: isEqual });
  /** The alarm track to play now: 1000 is silence. */
  private readonly track = computed(() => this.config().sound.disableSound ? 1000 : 1000 + this.info().audioSev);

  /** The alarm sound playing, if any. */
  private _alarm: { track: number; loop: ISoundLoop } | null = null;

  constructor() {
    const { data } = this;
    // Turned off in the settings, what arrives is ignored.
    const enabled = (): boolean => !this.config().disableNotifications;
    data.getNotificationMsgObservable().pipe(filter(enabled), takeUntilDestroyed()).subscribe(msg => {
      this.processNotificationDeltaMsg(msg);
      // At once: a browser delays effects while KIP is hidden, and an alarm must not wait.
      this.playAlarm(this.track());
    });
    data.getNotificationMetaObservable().pipe(filter(enabled), takeUntilDestroyed()).subscribe(meta => this.processNotificationDeltaMeta(meta));
    data.observePathUpdates().pipe(filter(({ kind }) => kind === 'meta'), takeUntilDestroyed()).subscribe(({ fullPath }) => {
      if (this._notifications().some(item => item.fromZone && isOwn(item) && dataPathOf(item) === fullPath)) this.zonesMeta.update(count => count + 1);
    });
    effect(() => {
      if (this.config().disableNotifications) this._notifications.set([]);
    });
    // The settings and the vessels received change it too.
    effect(() => {
      const track = this.track();
      untracked(() => this.playAlarm(track));
    });
    const { subscription } = inject(SignalKSubscriptionService);
    effect(() => {
      // Other vessels are no longer received: nothing would clear their notifications.
      if (subscription() === 'self') this._notifications.update(all => all.every(isOwn) ? all : all.filter(isOwn));
    });
    inject(DestroyRef).onDestroy(() => this.playAlarm(1000));
  }

  private find({ context, path }: { context: string; path: string }): INotification | undefined {
    return this._notifications().find(item => item.context === context && item.path === path);
  }

  /** Changes a notification, or adds it. */
  private change({ context, path }: { context: string; path: string }, change: Pick<INotification, 'value' | 'since' | 'fromZone'> | Pick<INotification, 'meta'>): void {
    const existing = this.find({ context, path });
    this._notifications.update(all => existing
      ? all.map(item => item === existing ? { ...item, ...change } : item)
      : [...all, { context, path, ...change }]);
  }

  private infoOf(): INotificationInfo {
    const severities = (notifications: readonly INotification[]) =>
      notifications.filter(concernsUs).flatMap(({ value }) => value ? [this.severityOf(value)] : []);
    const shown = severities(this.shown());
    const audioSev = Math.max(0, ...severities(this.alerts()).map(({ aSev }) => aSev));
    const visualSev = Math.max(0, ...shown.map(({ vSev }) => vSev));
    return { audioSev, visualSev, alarmCount: shown.length, isWarn: visualSev === 1, isAlarmEmergency: visualSev === 2 };
  }

  /**
   * Whether a notification only says in which zone a value is. Signal K gives `visual` to a zone whose level has no
   * method in the metadata: only the metadata says whether the user asked to be called.
   */
  private onlyColours(notification: INotification): boolean {
    if (!notification.fromZone || !isOwn(notification) || !notification.value) return false;
    return !this.data.getPathMeta(dataPathOf(notification))?.[`${notification.value.state as States}Method`];
  }

  private processNotificationDeltaMsg(delta: INotificationDelta) {
    if (delta.path.startsWith("notifications.security")) return;

    const existing = this.find(delta);
    if (delta.value === null) {
      if (existing?.value) this.change(delta, { value: undefined, since: undefined, fromZone: undefined });
      return;
    }
    if (!isNotificationValue(delta.value)) return;
    const fromZone = delta.source === ZONES_SOURCE;
    if (existing?.value && existing.fromZone === fromZone && !hasChanged(existing.value, delta.value)) return;
    this.change(delta, { value: delta.value, since: sinceOf(delta.value, delta.timestamp, existing), fromZone });
  }

  private processNotificationDeltaMeta({ context, path, meta }: IMeta) {
    this.change({ context, path }, { meta });
  }

  private severityOf(value: ISignalKNotification): { aSev: number; vSev: number } {
    const severity = NotificationsService.ALARM_SEVERITIES[value.state];
    if (!severity) {
      console.log("[Notification Service] Unknown Notification State\n" + JSON.stringify(value));
      return { aSev: 0, vSev: 0 };
    }

    const muteKey = stateToMuteKey[value.state as States];
    const sounds = value.method.includes(Methods.Sound) && !this.muted() && !(muteKey && this.config().sound[muteKey]);
    return { aSev: sounds ? severity.sound : 0, vSev: value.method.includes(Methods.Visual) ? severity.visual : 0 };
  }

  /**
   * Mutes the alarm sounds, or lets them play again, until KIP reloads.
   *
   * @param state True to mute.
   * @example notifications.mutePlayer(true);
   */
  mutePlayer(state: boolean) {
    this._alarm?.loop.setMuted(state);
    this.muted.set(state);
    this.playAlarm(this.track());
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
    loop.setMuted(this.muted());
    this._alarm = { track: trackId, loop };
  }
}

/** A notification of this vessel. */
function isOwn({ context }: INotification): boolean {
  return context === 'self';
}

/** The path whose value a notification of this vessel is about, as `DataService` names it. */
function dataPathOf({ path }: INotification): string {
  return path.replace('notifications.', 'self.');
}

/** Whether a notification counts for the badge and the sound. Another vessel's shows in the list, but only its emergency calls. */
function concernsUs(notification: INotification): boolean {
  return isOwn(notification) || notification.value?.state === States.Emergency;
}

/** When a notification was raised, else when it came to its state: a later message of the same state keeps the time. */
function sinceOf(value: ISignalKNotification, received: string | undefined, existing: INotification | undefined): string {
  if (isDate(value.createdAt)) return value.createdAt;
  if (existing?.since && existing.value?.state === value.state) return existing.since;
  return isDate(received) ? received : new Date().toISOString();
}

/** Any app can raise a notification: its date may be anything. */
function isDate(value: unknown): value is string {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value));
}

/** A notification value carries `state` and `method`; anything else on a notification path is ignored. */
function isNotificationValue(value: PathValue['value']): value is PathValue['value'] & ISignalKNotification {
  return typeof value === 'object' && value !== null && 'state' in value && 'method' in value;
}

/** What the panel shows or acts on changed. */
function hasChanged(previous: ISignalKNotification, next: ISignalKNotification): boolean {
  return previous.state !== next.state ||
    previous.message !== next.message ||
    previous.location !== next.location ||
    previous.id !== next.id ||
    !isEqual(previous.method, next.method) ||
    !isEqual(previous.status, next.status);
}
