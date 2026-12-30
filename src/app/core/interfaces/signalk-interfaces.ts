/**
 * This file contains Signal K data interfaces.
 *
 * Protocol types come from `@signalk/server-api` (`import type` only: the package is CommonJS).
 * KIP keeps its own types where they differ on purpose:
 * - `ISkMetadata`: richer than server-api's `MetaValue` (possible values, alarm methods, properties…);
 * - states, methods and zones: plain string values, where server-api uses runtime enums
 *   (`ALARM_STATE`, `ALARM_METHOD`) that the app cannot import.
 *
 * For internal Kip data interfaces, see app-interfaces file.
 */
import type { ALARM_METHOD, ALARM_STATE, Notification, PathValue, Source, SourceRef, Timestamp } from '@signalk/server-api';

// Metadata, Notification and Stream Subscription type restrictions.
export type TState = `${States}`;

export enum States {
  Normal = "normal",
  Nominal = "nominal",
  Alert = "alert",
  Warn = "warn",
  Alarm = "alarm",
  Emergency = "emergency"
}

/** Alerting states from least to most severe. */
const SEVERITY: readonly TState[] = [States.Alert, States.Warn, States.Alarm, States.Emergency];

/** The rank of a state, from 1 (alert) to 4 (emergency); 0 when it is not alerting. */
export function severity(state: TState | null | undefined): number {
  return state ? SEVERITY.indexOf(state) + 1 : 0;
}

export type TScaleType = "linear" | "logarithmic" | "squareroot" | "power";

type methods = ["visual", "sound"];
export type TMethod = methods[number];

export enum Methods {
  Visual = "visual",
  Sound = "sound"
}

/**
 * Services: signalk-delta service
 * Use in: Root Delta interface - Signal K (WebSocket stream) lowest level raw message interface.
 *
 * Description: lowest level object interface of all data updates send by the server. This includes
 * server Hello, request/response (PUTs and device access requests) and data updates.
 *
 * @memberof signalk-interfaces
 */
 export interface ISignalKDeltaMessage {
  // Server Hello message structure
  name?: string;
  roles?: string[];
  self?: string;
  version?: string;
  timestamp?:string;

  // Main data and meta updates structure
  context?: string;
  updates?: ISignalKUpdateMessage[];

  // Request/response response structure
  requestId?: string;
  state?: string;
  statusCode?: number;
  message?: string;

  // used as only when something goes wrong server side or when socket status changes (ei. socket closed by server)
  errorMessage?: string;
}

/**
 * Data Update message object interface.
 *
 * Services: signalk-delta service
 * Used in: IDeltaMessage.updates interface properties
 *
 * @memberof signalk-interfaces
 */
export interface ISignalKUpdateMessage {
  /** Always set by the server on the WebSocket (optional in server-api's `Update`, which also types plugin input). */
  $source: SourceRef;
  timestamp: Timestamp;
  source?: Source;
  values?: PathValue[];
  /** KIP's richer metadata, see `ISkMetadata`. */
  meta?: ISignalKMeta[];
}

/**
 * Signal K message object interface. Describes meta data received from server.
 *
 * Used by: signalk-delta (parser) and signalk-full (parser) services
 *
 * Included in: IUpdateMessage, IPathFullObject, IPathMetaObject
 *
 * Follow URL for full Signal K specification and description of fields:
 * @url https://signalk.org/specification/1.7.0/doc/data_model_metadata.html
 *
 * When present, metadata can be use for gauge configuration and the state of
 * values in a given scale. It's meant to help automatic gauge configuration, and describe
 * the type of data provided by a given path.
 *
 * @memberof signalk-interfaces
 */
 export interface ISignalKMeta {
  path: string; // not in the spec but always present in the data
  value: ISkMetadata;
}

export interface ISkMetadata {
  displayName?: string;
  shortName?: string;
  longName?: string;
  description: string;
  /** Optional Signal K metadata type (e.g. 'multiple' for multi-state controls) */
  type?: string;
  /** Optional list of possible values for multi-state control metadata */
  possibleValues?: ISkPossibleValue[];
  supportsPut?: boolean; // true if the path supports PUT (write) requests
  units: string;        // required if value is present. Describe the SK type of data
  timeout?: number;     // tells the consumer how long it should consider the value valid
  properties: object; // Not defined by Kip. Used by GPS and Ship details and other complex data types
  method?: TMethod[];
  displayScale?: ISkDisplayScale
  /** `<level>Method`: how a zone of that level calls the user. Without it, the zone only colours the gauges; Signal K may send `null` for none. */
  normalMethod?: TMethod[] | null;
  nominalMethod?: TMethod[] | null;
  alertMethod?: TMethod[] | null;
  warnMethod?: TMethod[] | null;
  alarmMethod?: TMethod[] | null;
  emergencyMethod?: TMethod[] | null;
  zones?: ISkZone[];
}

export interface ISkPossibleValue {
  title?: string;
  value: string | number | boolean;
  abbrev?: string;
  isOn?: boolean;
}

export interface ISkDisplayScale {
    lower?: number;
    upper?: number;
    type: TScaleType;
    power?: number;
}

export interface ISkZone {
  state: TState;
  lower?: number;
  upper?: number;
  message?: string;
}

/**
 * The value of a notification, as Signal K sends it: server-api's `Notification`, with its states and methods as the
 * plain strings of the JSON. Its time is the update's, not in the value; `createdAt` comes only with some.
 */
export type ISignalKNotification = Omit<Notification, 'state' | 'method'> & {
  state: `${ALARM_STATE}`;
  method: `${ALARM_METHOD}`[];
};
