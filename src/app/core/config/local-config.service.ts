import { computed, inject, Service, signal } from '@angular/core';
import type { IConnectionConfig } from '../interfaces/app-settings.interfaces';
import { AuthenticationService } from '../session/authentication.service';
import { UUID } from '../utils/uuid.util';

const LOCAL_CONFIG_KEY = 'connectionConfig';
const LOCAL_CONFIG_VERSION = 13;

/** What the upgrade reads from settings of versions 9 to 12; the other fields are dropped. */
interface IConnectionConfigV12 {
  configVersion?: number;
  kipUUID?: string;
  signalKSubscribeAll?: boolean;
  /** The configuration is on the server, so a user signs in on this device. */
  useSharedConfig?: boolean;
}

/** The settings of a device that has none yet: no name, Remote Control off. */
const DEVICE_DEFAULTS = { deviceName: '', remoteControl: false } as const;

function newLocalConfig(): IConnectionConfig {
  return { configVersion: LOCAL_CONFIG_VERSION, kipUUID: UUID.create(), unsubscribeRemoteSources: false, signInExpected: true, ...DEVICE_DEFAULTS };
}

/** This device's own settings, as `LocalConfigService.setDevice()` changes them. */
export type TDeviceSettings = Pick<IConnectionConfig, 'deviceName' | 'remoteControl'>;

/**
 * Reads the local configuration stored in this browser. A configuration saved by an older KIP (versions 9 to 12) is
 * converted to the current version; anything else unreadable gives a new configuration.
 *
 * @param raw The stored text, or null when there is none.
 * @returns The configuration in the current version, and whether it differs from what is stored.
 * @example const { config, changed } = readLocalConfig(localStorage.getItem('connectionConfig'));
 */
export function readLocalConfig(raw: string | null): { config: IConnectionConfig; changed: boolean } {
  let stored: unknown = null;
  try {
    stored = raw ? JSON.parse(raw) : null;
  } catch {
    stored = null;
  }
  if (!stored || typeof stored !== 'object') return { config: newLocalConfig(), changed: true };

  const version = (stored as IConnectionConfigV12).configVersion;
  if (version === LOCAL_CONFIG_VERSION) {
    // Version 13 is still in development: a setting it gained since, or one of the wrong type, takes its default.
    const saved = stored as Partial<Record<keyof IConnectionConfig, unknown>>;
    const deviceName = typeof saved.deviceName === 'string' ? saved.deviceName : DEVICE_DEFAULTS.deviceName;
    const remoteControl = typeof saved.remoteControl === 'boolean' ? saved.remoteControl : DEVICE_DEFAULTS.remoteControl;
    const kipUUID = typeof saved.kipUUID === 'string' && saved.kipUUID ? saved.kipUUID : UUID.create();
    const config = { ...(stored as IConnectionConfig), kipUUID, deviceName, remoteControl };
    const changed = kipUUID !== saved.kipUUID || deviceName !== saved.deviceName || remoteControl !== saved.remoteControl;
    return { config, changed };
  }
  if (typeof version === 'number' && version >= 9 && version < LOCAL_CONFIG_VERSION) {
    const old = stored as IConnectionConfigV12;
    return {
      config: {
        configVersion: LOCAL_CONFIG_VERSION,
        kipUUID: old.kipUUID || UUID.create(),
        unsubscribeRemoteSources: old.signalKSubscribeAll === false,
        signInExpected: old.useSharedConfig ?? true,
        ...DEVICE_DEFAULTS
      },
      changed: true
    };
  }
  return { config: newLocalConfig(), changed: true };
}

/**
 * The local configuration: what stays in this browser, never on the server, and is read before any session,
 * unlike `ConfigService`'s, which follows the user or device. It holds this device's id (its remote control
 * paths, and the client id of a device access token), its name and whether Remote Control is on (D20), whether a
 * user signs in on it, whether its WebSocket leaves out remote sources, and the theme of its startup screen. The only
 * owner of the stored `connectionConfig`, which index.html also reads, for that theme.
 */
@Service()
export class LocalConfigService {
  private readonly auth = inject(AuthenticationService);
  private readonly config = signal<IConnectionConfig>(this.load());

  /** This device's id. */
  public readonly kipUUID = computed(() => this.config().kipUUID);
  /** This device's name; empty until it is given. */
  public readonly deviceName = computed(() => this.config().deviceName);
  /** Other KIP devices may view and control this one. */
  public readonly remoteControl = computed(() => this.config().remoteControl);
  /** A user signs in on this device: with no session, KIP opens the sign-in page at startup. */
  public readonly signInExpected = computed(() => this.config().signInExpected);
  /** The WebSocket leaves out remote sources (AIS, DSC targets). `SignalKSubscriptionService` applies it at once. */
  public readonly unsubscribeRemoteSources = computed(() => this.config().unsubscribeRemoteSources);
  /** A device with a device token keeps its id: its token is tied to it (D17). */
  public readonly canReset = computed(() => !this.auth.isDeviceSession());

  /**
   * Whether a user signs in on this device. False when the user continues without signing in or signs out.
   *
   * @param expected True to open the sign-in page at startup when nobody is signed in.
   * @example localConfig.setSignInExpected(false);
   */
  public setSignInExpected(expected: boolean): void {
    this.save({ ...this.config(), signInExpected: expected });
  }

  /**
   * Whether the WebSocket leaves out remote sources. Applies at once.
   *
   * @param unsubscribe True to receive only this vessel's data.
   * @example localConfig.setUnsubscribeRemoteSources(true);
   */
  public setUnsubscribeRemoteSources(unsubscribe: boolean): void {
    this.save({ ...this.config(), unsubscribeRemoteSources: unsubscribe });
  }

  /**
   * Changes this device's own settings: its name, and whether Remote Control is on.
   *
   * @param changes The settings to change.
   * @example localConfig.setDevice({ deviceName: 'Mast' });
   */
  public setDevice(changes: Partial<TDeviceSettings>): void {
    this.save({ ...this.config(), ...changes });
  }

  /**
   * Keeps the theme of the session for the next startup, which shows before the configuration is read.
   *
   * @param light True for the light theme, false for the dark one.
   * @example localConfig.setLightTheme(true);
   */
  public setLightTheme(light: boolean): void {
    if (this.config().lightTheme !== light) this.save({ ...this.config(), lightTheme: light });
  }

  /**
   * Starts this device's settings over, with a new id, no name and Remote Control off. Refused for a device with a
   * device token (D17). The services that use the id or the settings follow their signals; KIP stops waiting on a
   * device access request sent under the old id.
   *
   * @returns True when the settings were reset.
   * @example if (localConfig.reset()) toast.completed('Connection settings reset.');
   */
  public reset(): boolean {
    if (!this.canReset()) return false;
    // The session goes on, and so does its theme.
    this.save({ ...newLocalConfig(), lightTheme: this.config().lightTheme });
    this.auth.cancelDeviceAccessRequest();
    return true;
  }

  private load(): IConnectionConfig {
    const { config, changed } = readLocalConfig(localStorage.getItem(LOCAL_CONFIG_KEY));
    if (changed) localStorage.setItem(LOCAL_CONFIG_KEY, JSON.stringify(config));
    return config;
  }

  private save(config: IConnectionConfig): void {
    this.config.set(config);
    localStorage.setItem(LOCAL_CONFIG_KEY, JSON.stringify(config));
  }
}
