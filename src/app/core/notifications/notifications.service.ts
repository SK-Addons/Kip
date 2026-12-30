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
import { DataService } from '../data/data.service';
import { SignalKDeltaService } from '../signalk/signalk-delta.service';
import { isEqual } from 'lodash-es';
import { ISignalKNotification, Methods, severity, States } from '../interfaces/signalk-interfaces';
import { isDisabled, isMuted } from './notification-settings';
import { INotificationDelta } from '../interfaces/app-interfaces';

/** The looping sound of each alarm track. Track 1000 is silence. */
const alarmTrack: Record<number, TSoundName> = {
  1001: 'alert',
  1002: 'warn',
  1003: 'alarm',
  1004: 'emergency',
};

/** The `$source` of the notifications Signal K raises itself, from the zones of a path. */
const ZONES_SOURCE = 'self.notificationhandler';

export interface INotification {
  /** The vessel it is about: `self` for this one, else its Signal K context. Two vessels may have the same path. */
  context: string;
  path: string;
  value: ISignalKNotification;
  /** When it was raised, else when it came to its present state. A rise to a higher level starts it again. */
  since: string;
  /** KIP was there when it came to its present state: `since` is that time. Else it may be the one of a later message. */
  live: boolean;
  /** Whether a zone of its path raised it. */
  fromZone: boolean;
}

/** The alarm sounds on this device: they play, are cut until the user brings them back, or are cut for a few minutes. */
export type TAlarmSound = 'on' | 'off' | 'snooze';

/** How long a Snooze cuts the alarm sounds. */
export const SNOOZE_MINUTES = 5;

/**
 * The notifications of the session, and the alarm sound they ask for. Deltas arrive one by one from
 * `SignalKDeltaService`; what they leave is in signals, which the settings change too.
 *
 * @example const count = inject(NotificationsService).counted().length;
 */
@Service({ autoProvided: false })
export class NotificationsService {
  private readonly config = inject(ConfigService).settings.notificationConfig;
  private readonly sound = inject(SoundService);
  private readonly data = inject(DataService);

  /** All that arrived, whatever the settings: what is turned on again shows at once, an emergency above all. */
  private readonly received = signal<INotification[]>([]);
  /**
   * The present notifications, one per vessel and Signal K path, for the widgets; replaced at each change, never changed in
   * place. Empty while the notifications are disabled in the settings. The setting of the emergencies does not act on it.
   */
  public readonly notifications = computed<INotification[]>(() => this.config().disableNotifications ? [] : this.received());
  /** The emergencies that arrived, disabled in the settings or not: for what must be kept from the moment they arrive. */
  public readonly receivedEmergencies = computed(() => this.received().filter(isEmergency), { equal: isEqual });
  /** Grows when the metadata of a zone's path changes: `DataService` keeps the metadata, without a signal. */
  private readonly zonesMeta = signal(0);
  /** Those that call the user, by a card or a sound. The emergencies have their own setting: a notification's never acts on them. */
  private readonly alerts = computed(() => {
    this.zonesMeta();
    const config = this.config();
    return this.received().filter(item => !isDisabled(config, item.value.state)
      && (isAcknowledged(item) || item.value.method.length > 0) && !this.onlyColours(item));
  });
  /**
   * The notifications to show in the panel, those of other vessels too: their method has `visual`. Normal and nominal say that
   * all is well: they never show. An acknowledged one stays, whatever its method: Signal K empties it, but the problem is not
   * over. A zone whose level has no method in the metadata only colours the gauges: it is not here.
   */
  public readonly shown = computed(() => this.alerts().filter(item =>
    isAcknowledged(item) || (!isAllWell(item) && item.value.method.includes(Methods.Visual))), { equal: isEqual });
  private readonly _alarmSound = signal<TAlarmSound>('on');
  /** Whether the alarm sounds play on this device, as the user last chose, until KIP reloads or the user changes. */
  public readonly alarmSound = this._alarmSound.asReadonly();
  private readonly _snoozeLeft = signal(0);
  /** The seconds left to a Snooze; 0 out of one. */
  public readonly snoozeLeft = this._snoozeLeft.asReadonly();
  private snoozeTimer: ReturnType<typeof setInterval> | undefined;
  /** The emergencies that sound, already seen: a new one ends a Snooze. */
  private knownEmergencies: ReadonlySet<string> = new Set();
  /** Those shown that count for the floating button: this vessel's, and the emergencies of the others. */
  public readonly counted = computed(() => this.shown().filter(concernsUs));
  /** An emergency shows, and the settings mute it: the panel and the floating button say that it is silent (NT-7). */
  public readonly emergencyMuted = computed(() => isMuted(this.config(), States.Emergency) && this.shown().some(isEmergency));
  /** The most severe level that sounds. */
  private readonly loudest = computed(() => Math.max(0, ...this.alerts().filter(concernsUs).map(({ value }) => this.soundOf(value))));
  /** The alarm track to play now: 1000 is silence. */
  private readonly track = computed(() => this._alarmSound() !== 'on' ? 1000 : 1000 + this.loudest());

  /** The alarm sound playing, if any. */
  private _alarm: { track: number; loop: ISoundLoop } | null = null;

  constructor() {
    inject(SignalKDeltaService).subscribeNotificationsUpdates().pipe(takeUntilDestroyed()).subscribe(msg => {
      this.processNotificationDeltaMsg(msg);
      this.endSnoozeForNewEmergency();
      // At once: a browser delays effects while KIP is hidden, and an alarm must not wait.
      this.playAlarm(this.track());
    });
    this.data.observePathUpdates().pipe(filter(({ kind }) => kind === 'meta'), takeUntilDestroyed()).subscribe(({ fullPath }) => {
      if (this.received().some(item => item.fromZone && isOwn(item) && dataPathOf(item) === fullPath)) this.zonesMeta.update(count => count + 1);
    });
    // The settings, the metadata and the vessels received change them too.
    effect(() => {
      this.alerts();
      untracked(() => this.endSnoozeForNewEmergency());
    });
    effect(() => {
      const track = this.track();
      untracked(() => this.playAlarm(track));
    });
    const { subscription } = inject(SignalKSubscriptionService);
    effect(() => {
      // Other vessels are no longer received: nothing would clear their notifications.
      if (subscription() === 'self') this.received.update(all => all.every(isOwn) ? all : all.filter(isOwn));
    });
    inject(DestroyRef).onDestroy(() => {
      clearInterval(this.snoozeTimer);
      this.playAlarm(1000);
    });
  }

  private find({ context, path }: { context: string; path: string }): INotification | undefined {
    return this.received().find(item => item.context === context && item.path === path);
  }

  /** Changes a notification, or adds it. */
  private change({ context, path }: { context: string; path: string }, change: Omit<INotification, 'context' | 'path'>): void {
    const existing = this.find({ context, path });
    this.received.update(all => existing
      ? all.map(item => item === existing ? { ...item, ...change } : item)
      : [...all, { context, path, ...change }]);
  }

  /**
   * Whether a notification only says in which zone a value is. Signal K gives `visual` to a zone whose level has no
   * method in the metadata: only the metadata says whether the user asked to be called.
   */
  private onlyColours(notification: INotification): boolean {
    if (!notification.fromZone || !isOwn(notification)) return false;
    return !this.data.getPathMeta(dataPathOf(notification))?.[`${notification.value.state as States}Method`];
  }

  private processNotificationDeltaMsg(delta: INotificationDelta) {
    if (delta.path.startsWith("notifications.security")) return;

    const existing = this.find(delta);
    if (delta.value === null) {
      if (existing) this.received.update(all => all.filter(item => item !== existing));
      return;
    }
    if (!isNotificationValue(delta.value) && !(existing && isEnd(delta.value))) return;
    const value = readNotification(delta.value);
    const fromZone = delta.source === ZONES_SOURCE;
    if (existing && existing.fromZone === fromZone && isEqual(existing.value, value)) return;
    const since = sinceOf(value, delta.timestamp, existing);
    this.change(delta, { value, since, live: existing?.since === since ? existing.live : !delta.replayed, fromZone });
  }

  /** How severe the level of a notification is when it sounds; 0 when it does not, or when the settings mute it. */
  private soundOf(value: ISignalKNotification): number {
    return value.method.includes(Methods.Sound) && !isMuted(this.config(), value.state) ? levelOf(value) : 0;
  }

  /**
   * Cuts the alarm sounds of this device, or brings them back. A Snooze ends by itself after `SNOOZE_MINUTES`, or with a
   * new emergency; 'off' lasts until the user ends it. KIP starts with the sounds on.
   *
   * @param sound What the user chose.
   * @example notifications.setAlarmSound('snooze');
   */
  public setAlarmSound(sound: TAlarmSound): void {
    clearInterval(this.snoozeTimer);
    this._snoozeLeft.set(0);
    this._alarmSound.set(sound);
    if (sound === 'snooze') this.startSnooze();
    this.playAlarm(this.track());
  }

  /**
   * Counts down to the end of the Snooze, by the clocks: a browser slows the timers of a page in the background. Two of
   * them, as each can stop the end from coming: the system's may be set back, the page's may stop while the device sleeps.
   */
  private startSnooze(): void {
    const [date, page] = [Date.now(), performance.now()];
    const count = (): void => {
      const elapsed = Math.max(Date.now() - date, performance.now() - page);
      const left = Math.ceil(SNOOZE_MINUTES * 60 - elapsed / 1000);
      if (left > 0) this._snoozeLeft.set(left);
      else this.setAlarmSound('on');
    };
    count();
    this.snoozeTimer = setInterval(count, 1000);
  }

  /** An emergency that sounds, and that was not there before, ends a Snooze. One raised again is another one. */
  private endSnoozeForNewEmergency(): void {
    const emergencies = this.alerts()
      .filter(({ value }) => this.soundOf(value) === severity(States.Emergency))
      .map(({ context, path, value }) => [context, path, value.id, value.createdAt].join(' '));
    const isNew = emergencies.some(key => !this.knownEmergencies.has(key));
    this.knownEmergencies = new Set(emergencies);
    if (isNew && this._alarmSound() === 'snooze') this.setAlarmSound('on');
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
    this._alarm = { track: trackId, loop: this.sound.loop(name) };
  }
}

/**
 * Normal, nominal or no level at all: nothing to tell. A level that Signal K does not define still calls the user. This filter
 * alone keeps normal and nominal out of the panel and the floating button, which can still draw them.
 */
function isAllWell({ value: { state } }: INotification): boolean {
  return !state || state === States.Normal || state === States.Nominal;
}

/** A notification of this vessel. */
export function isOwn({ context }: INotification): boolean {
  return context === 'self';
}

/** A notification at the emergency level, whatever its path. */
export function isEmergency({ value }: INotification): boolean {
  return value.state === States.Emergency;
}

/** Somebody takes care of it, and it is not over: Signal K can leave the status on one that is back to normal. */
export function isAcknowledged({ value }: INotification): boolean {
  return value.status?.acknowledged === true && levelOf(value) > 0;
}

/** The path whose value a notification of this vessel is about, as `DataService` names it. */
export function dataPathOf({ path }: INotification): string {
  return path.replace('notifications.', 'self.');
}

/** The path of a notification without its first part, which all have: for what the user reads. */
export function shortPathOf({ path }: INotification): string {
  return path.replace('notifications.', '');
}

/** Tells a notification from the others: there is one per vessel and path. */
export function keyOf({ context, path }: INotification): string {
  return `${context} ${path}`;
}

/** Whether a notification counts for the floating button and the sound. Another vessel's shows in the list, but only its emergency calls. */
function concernsUs(notification: INotification): boolean {
  return isOwn(notification) || isEmergency(notification);
}

/**
 * When a notification was raised, else when it came to its state: a later message of the same state keeps the time. One
 * that rises to a higher level starts again from there.
 */
function sinceOf(value: ISignalKNotification, received: string | undefined, existing: INotification | undefined): string {
  const createdAt = isDate(value.createdAt) ? value.createdAt : undefined;
  if (createdAt && createdAt !== existing?.value.createdAt) return createdAt;
  if (existing?.value.state === value.state) return existing.since;
  if (createdAt && existing && levelOf(value) < levelOf(existing.value)) return createdAt;
  return isDate(received) ? received : new Date().toISOString();
}

/** The rank of a notification's level, up to 4 for an emergency: 0 when it is no alert. */
export function levelOf({ state }: ISignalKNotification): number {
  return severity(state);
}

/** Any app can raise a notification: its date may be anything. */
function isDate(value: unknown): value is string {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value));
}

/** Any app can raise a notification: its method may be missing or a text, and its texts may be anything. */
function readNotification(sent: ISignalKNotification): ISignalKNotification {
  const text = (value: unknown): string => typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  return { ...sent, method: sent.method ? [sent.method].flat() : [], message: text(sent.message), location: text(sent.location) || undefined };
}

/** The problem is over: some apps say so without a method. */
function isEnd(value: PathValue['value']): value is PathValue['value'] & ISignalKNotification {
  return typeof value === 'object' && value !== null && 'state' in value && ['normal', 'nominal'].includes(String(value.state));
}

/** A notification value carries `state` and `method`; anything else on a notification path is ignored. */
function isNotificationValue(value: PathValue['value']): value is PathValue['value'] & ISignalKNotification {
  return typeof value === 'object' && value !== null && 'state' in value && 'method' in value;
}
