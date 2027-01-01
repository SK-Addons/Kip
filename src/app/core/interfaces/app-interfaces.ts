/*********************************************************************************
 * This file contains the most, but not all, common KIP App internal data types and
 * structure interfaces. They are used by various services, components and widgets.
 *
 * For external data interfaces, such as Signal K, see signalk-interfaces file.
 *********************************************************************************/

import type { PathValue } from '@signalk/server-api';
import { ISkMetadata, TState } from "./signalk-interfaces";

/** A notification as it arrives, with the vessel it is about. */
export interface INotificationDelta extends PathValue {
  /** When Signal K sent it. */
  timestamp?: string;
  /** What raised it: Signal K's `$source`. */
  source?: string;
  /** `self` for this vessel, else its Signal K context, such as `vessels.urn:mrn:imo:mmsi:123456789`. */
  context: string;
  /**
   * It came with the first messages of a connection: Signal K then sends again what it already had, some of it with the
   * time of its last change. What it is about may have happened long before.
   */
  replayed: boolean;
}

/**
 * An App data structure that represents the values (ie. sensor data)
 * of a path. Used as a Read/Write interface on internal App paths data source.

 * Use by: signalk-full services (parser), signalk-delta services (parser) and
 * Signal K services (internal app dataSource)
 *
 * @memberof app-interfaces
 */
 export interface IPathValueData {
  /** `self` for this vessel, else its Signal K context. */
  context: string;
  path: string;
  source: string;
  /** Reading timestamp. For a timed-out value: the timestamp of the source's last good reading. */
  timestamp: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  value: any;
  /** Set when Signal K timed the value out: when the server declared it stale. */
  staleSince?: string;
  /** For a timed-out value: the source's last good value, used to infer the path type. */
  lastValue?: unknown;
  /** For a value flattened out of an object: the object's path (e.g. `navigation.position`). */
  objectRoot?: string;
}

/**
 * Post-processed Signal K path update emitted by DataService.
 * - fullPath is normalized with context (self, vessels, atons, etc.)
 * - kind identifies whether the change is a data delta, a state-only change or a metadata change
 *   ('meta': the path's metadata was set or changed; no payload, read it with getPathMeta)
 * - update contains the raw delta payload for data events
 */
export interface IPathUpdateEvent {
  fullPath: string;
  kind: 'data' | 'state' | 'meta';
  update?: IPathValueData;
}

/**
 * An App data structure that represents a path's complete data structure:
 * Path properties, value, value data type, data sources,
 * data zone state, meta data, etc.
 *
 * In latest SK implementation with support for Source priority, we
 * should always have one unique value per path. Without Priority each sources
 * will, inturn, update the path value, and it's own source value, causing
 * erratic path value updates. This is by design.
 * To prevent this, users need to set Priority rules or select a specific source.
 *
 * Use by: data-browser (consumer) and Signal K services (internal data source)
 *
 * @memberof app-interfaces
 */
 export interface ISkPathData {
  path: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  pathValue: any;
  pathTimestamp: string | undefined;
  type: string | undefined;
  /** It sent a value other than null, now or before. */
  hasSent?: boolean;
  state: TState;
  defaultSource?: string; // default source
  /** When Signal K declared the path value stale (last delta wins); undefined while fresh. */
  staleSince?: string;
  /** While stale: the last good value; undefined while fresh. */
  lastValue?: unknown;
  sources: Record<string, { // per source data
      sourceTimestamp: string;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      sourceValue: any;
      /** When Signal K declared this source's value stale; undefined while fresh. */
      sourceStaleSince?: string;
      /** While stale: this source's last good value; undefined while fresh. */
      sourceLastValue?: unknown;
    }>;
  meta?: ISkMetadata;
}

/**
 * An App data structure that represents meta values of a path.
 *
 * Use by: modal-path-selection (consumer), Zones component, and Signal K (internal
 * data source) service
 *
 * @memberof app-interfaces
 */
 export interface IPathMetaData {
  path: string;
  meta?: ISkMetadata;
}

export interface IMeta {
  /** `self` for this vessel, else its Signal K context. */
  context: string,
  path: string;
  meta: ISkMetadata;
}

/**
 * KIP remote display models sourced from the Signal K data tree.
 *
 * @example
 * ```ts
 * const display: IKipDisplayInfo = {
 *   displayId: '881d9185-426e-4dc3-bb95-ed58b81392c1',
 *   displayName: 'Helm Port'
 * };
 * ```
 */
export interface IKipDisplayInfo {
  /** KIP instance UUID */
  displayId: string;
  /** Optional friendly name (nullable) */
  displayName: string | null;
}

/**
 * A single remote-selectable dashboard entry.
 *
 * @example
 * ```ts
 * const screen: IKipScreenItem = { id: 'dash-nav', name: 'Navigation', icon: 'sailing' };
 * ```
 */
export interface IKipScreenItem {
  /** Unique dashboard identifier. */
  id: string;
  /** Human-readable dashboard title. */
  name: string;
  /** SVG icon identifier used by the UI. */
  icon: string;
}

/**
 * Ordered list of remote-selectable dashboards for a display.
 *
 * @example
 * ```ts
 * const screens: IKipDisplayScreen = [
 *   { id: 'dash-nav', name: 'Navigation', icon: 'sailing' }
 * ];
 * ```
 */
export type IKipDisplayScreen = IKipScreenItem[];

