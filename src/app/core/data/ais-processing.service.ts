import { DestroyRef, inject, signal, Service } from '@angular/core';
import { Subject, interval, merge, throttleTime } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DataService, IPathStaleness, IPathUpdate, IPathUpdateWithPath } from './data.service';
import { normalizeAngle } from '../utils/angle.util';

const AIS_DEBUG = false;
const THROTTLE_MS = 250;
// Target eviction bounds unbounded growth. Many Signal K setups never send an
// explicit `status: 'remove'`, so without this every distinct MMSI ever heard
// would accumulate for the app lifetime, making every flush + radar render
// O(targets) and heavier over uptime (the "unresponsive after a while" freeze).
const TARGET_TTL_MS = 60 * 60 * 1000; // drop targets not heard from in 60 minutes. Safe measure only as normally the AIS status field, published by the KIP server plugin (or sk-ais-status-plugin, if installed), is used to remove targets.
const MAX_TARGETS = 500;              // hard cap on retained targets
const EVICTION_SWEEP_MS = 5 * 60 * 1000;      // periodic stale-target sweep cadence

type AisClass = 'A' | 'B' | undefined;
type AisTargetType = 'vessel' | 'aton' | 'basestation' | 'sar';
export type AisStatus = 'unconfirmed' | 'confirmed' | 'lost' | 'remove';

export interface Position {
  latitude?: number;
  longitude?: number;
  altitude?: number;
}

export interface AisTarget {
  context: string;
  mmsi?: string;
  name?: string;
  type: AisTargetType;
  ais: {
    class?: AisClass;
    status?: AisStatus;
  };
  position?: Position;
  lastPositionAt?: number; // timestamp of last position report
  lastUpdateAt: number; // timestamp of last update of any kind
  /** The target's Signal K context. */
  id: string;
}

interface AisVesselLike extends AisTarget {
  callsign?: string;
  destination?: string;
  eta?: string;
  imo?: string;
  design?: {
    beam?: number;
    length?: {
      overall?: number;
      hull?: number;
      waterline?: number;
    };
    draft?: {
      maximum?: number;
      minimum?: number;
      current?: number;
      canoe?: number;
    };
    aisShipType?: {
      id?: number;
      name?: string;
    };
  };
  navState?: string;
  headingTrue?: number;
  courseOverGroundTrue?: number;
  speedOverGround?: number;
  rateOfTurn?: number;
  specialManeuver?: string;
  // Collision avoidance fields from SignalK AIS Target Prioritizer plugin
  closestApproach?: {
    distance?: number; // NM
    timeTo?: number;   // s
    range?: number;    // NM
    bearing?: number;  // deg
    collisionRiskRating?: number; // lower is more risky
  };
}

export interface AisVessel extends AisVesselLike {
  type: 'vessel';
}

export interface AisSar extends AisVesselLike {
  type: 'sar';
}

export interface AisAton extends AisTarget {
  type: 'aton';
  typeId?: number;
  typeName?: string;
  virtual?: boolean;
  offPosition?: boolean;
}

export interface AisBasestation extends AisTarget {
  type: 'basestation';
}

export type AisTrack = AisVessel | AisSar | AisAton | AisBasestation;

export interface OwnShipState {
  /** The last one known, even once it is no longer current. */
  position?: Position;
  headingTrue?: number;
  courseOverGroundTrue?: number;
  speedOverGround?: number;
  /** Signal K timed the position out. */
  positionStale?: boolean;
  /** Neither the course nor the heading is live, and Signal K timed one of them out. */
  orientationStale?: boolean;
  /** The last course, else heading, in radians: also while stale. */
  lastOrientation?: number;
}

interface AisUpdate {
  context: string;
  type: AisTargetType;
  path: string;
  value: unknown;
  timestampMs: number;
}

const AIS_TREE_PREFIXES = [
  'atons.urn:mrn:imo:mmsi:*',
  'shore.basestations.urn:mrn:imo:mmsi:*',
  'vessels.urn:mrn:imo:mmsi:*',
  'sar.urn:mrn:imo:mmsi:*'
];

const AIS_CONTEXT_PREFIXES: { prefix: string; type: AisTargetType }[] = [
  { prefix: 'atons.urn:mrn:imo:mmsi:', type: 'aton' },
  { prefix: 'shore.basestations.urn:mrn:imo:mmsi:', type: 'basestation' },
  { prefix: 'vessels.urn:mrn:imo:mmsi:', type: 'vessel' },
  { prefix: 'sar.urn:mrn:imo:mmsi:', type: 'sar' }
];

const SELF_NAV_PREFIX = 'self.navigation.*';
const OWN_POSITION = 'navigation.position';
const OWN_COURSE = 'navigation.courseOverGroundTrue';
const OWN_HEADING = 'navigation.headingTrue';

@Service({ autoProvided: false })
export class AisProcessingService {
  private readonly data = inject(DataService);
  private readonly destroyRef = inject(DestroyRef);

  /** The targets by context. */
  private readonly tracks = new Map<string, AisTrack>();
  private maxTargets = MAX_TARGETS;
  private targetTtlMs = TARGET_TTL_MS;
  private readonly targetsDirty$ = new Subject<void>();
  private readonly ownShipDirty$ = new Subject<void>();
  private pendingOwnShip: OwnShipState = {};
  /** The paths of the own ship that Signal K timed out, with their last value. */
  private readonly ownShipTimedOut = new Map<string, unknown>();

  private readonly _targets = signal<AisTrack[]>([]);
  private readonly _ownShip = signal<OwnShipState>({});
  private readonly _hasCollisionRiskData = signal(false);

  public readonly targets = this._targets.asReadonly();
  public readonly ownShip = this._ownShip.asReadonly();
  public readonly hasCollisionRiskData = this._hasCollisionRiskData.asReadonly();

  public getBearingTrue(from: Position, to: Position): number | null {
    if (
      typeof from.latitude !== 'number'
      || typeof from.longitude !== 'number'
      || typeof to.latitude !== 'number'
      || typeof to.longitude !== 'number'
    ) return null;
    const phi1 = from.latitude * Math.PI / 180;
    const phi2 = to.latitude * Math.PI / 180;
    const dLon = (to.longitude - from.longitude) * Math.PI / 180;

    const y = Math.sin(dLon) * Math.cos(phi2);
    const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLon);
    const bearing = Math.atan2(y, x) * 180 / Math.PI;
    return normalizeAngle(bearing);
  }

  constructor() {
    const aisTree$ = merge(...AIS_TREE_PREFIXES.map(prefix => this.data.subscribePathTree(prefix)));
    aisTree$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(event => this.handleAisTreeUpdate(event));

    this.data.subscribePathTree(SELF_NAV_PREFIX)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(event => this.handleOwnShipTreeUpdate(event));

    // DataService dropped a target's data (KIP stopped receiving remote sources): the target goes with it.
    this.data.pathsRemoved$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(paths => this.removeTracksOf(paths));

    this.targetsDirty$
      .pipe(throttleTime(THROTTLE_MS, undefined, { leading: true, trailing: true }), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.flushTargetsSignal());

    // Periodically evict stale targets so the retained set (and thus flush +
    // radar render cost) stays bounded over long uptime.
    interval(EVICTION_SWEEP_MS)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.evictStaleTracks(Date.now()));

    // Coalesce own-ship updates to the target cadence and only push the signal
    // when a value actually changed, so the radar doesn't do a full re-render on
    // every raw GPS/compass fix.
    this.ownShipDirty$
      .pipe(throttleTime(THROTTLE_MS, undefined, { leading: true, trailing: true }), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.flushOwnShip());
  }

  private handleAisTreeUpdate(event: IPathUpdateWithPath): void {
    const match = this.matchAisContext(event.path);
    if (!match) return;

    if (AIS_DEBUG) {
      console.debug('[AIS] update', {
        context: match.context,
        path: match.path,
        type: match.type,
        value: event.update.data.value
      });
    }

    this.applyAisUpdate({
      context: match.context,
      type: match.type,
      path: match.path,
      value: event.update.data.value,
      timestampMs: this.toTimestampMs(event.update.data.timestamp)
    });
  }

  private handleOwnShipTreeUpdate(event: IPathUpdateWithPath): void {
    if (!event.path.startsWith('self.')) return;
    const path = event.path.slice('self.'.length);
    this.applyOwnShipUpdate(path, event.update);

    if (AIS_DEBUG) {
      //console.debug('[AIS] ownShip', { path, value: event.update.data.value });
    }
  }

  private matchAisContext(fullPath: string): { context: string; path: string; type: AisTargetType } | null {
    for (const entry of AIS_CONTEXT_PREFIXES) {
      if (!fullPath.startsWith(entry.prefix)) continue;
      const idx = fullPath.indexOf('.', entry.prefix.length);
      if (idx === -1) return null;
      return {
        context: fullPath.slice(0, idx),
        path: fullPath.slice(idx + 1),
        type: entry.type
      };
    }
    return null;
  }

  private applyOwnShipUpdate(path: string, { data: { value }, staleness }: IPathUpdate): void {
    const next = { ...this.pendingOwnShip } as OwnShipState;
    // KIP may start once the position is stale already: its last value then says where the boat was.
    const lastKnown = staleness.stale ? staleness.lastValue : value;
    const position = this.readPositionValue(lastKnown);

    switch (path) {
      case OWN_POSITION:
        if (position) {
          next.position = position;
        }
        break;
      case 'navigation.position.latitude':
        {
          const lat = this.toNumberOrUndefined(lastKnown);
          if (lat !== undefined) next.position = { ...(next.position ?? {}), latitude: lat };
        }
        break;
      case 'navigation.position.longitude':
        {
          const lon = this.toNumberOrUndefined(lastKnown);
          if (lon !== undefined) next.position = { ...(next.position ?? {}), longitude: lon };
        }
        break;
      case OWN_HEADING:
        next.headingTrue = this.toNumberOrUndefined(value);
        break;
      case OWN_COURSE:
        next.courseOverGroundTrue = this.toNumberOrUndefined(value);
        break;
      case 'navigation.speedOverGround':
        next.speedOverGround = this.toNumberOrUndefined(value);
        break;
      default:
        return;
    }

    this.noteTimedOut(path, value, staleness);
    this.pendingOwnShip = { ...next, ...this.ownShipStaleness(next) };
    this.ownShipDirty$.next();
  }

  private noteTimedOut(path: string, value: unknown, { stale, lastValue }: IPathStaleness): void {
    const isPosition = path.startsWith(OWN_POSITION);
    if (stale) this.ownShipTimedOut.set(path, lastValue);
    // A position that comes back without a value leaves the old one shown: it stays stale.
    else if (value !== null || !isPosition) this.ownShipTimedOut.delete(path);
  }

  private ownShipStaleness({ courseOverGroundTrue, headingTrue, lastOrientation }: OwnShipState): Partial<OwnShipState> {
    const timedOut = this.ownShipTimedOut;
    const live = courseOverGroundTrue ?? headingTrue;
    return {
      positionStale: [...timedOut.keys()].some(path => path.startsWith(OWN_POSITION)),
      orientationStale: live === undefined && (timedOut.has(OWN_COURSE) || timedOut.has(OWN_HEADING)),
      lastOrientation: live ?? lastOrientation
        ?? this.toNumberOrUndefined(timedOut.get(OWN_COURSE)) ?? this.toNumberOrUndefined(timedOut.get(OWN_HEADING))
    };
  }

  private flushOwnShip(): void {
    if (!this.ownShipChanged(this._ownShip(), this.pendingOwnShip)) return;
    this._ownShip.set(this.pendingOwnShip);
  }

  private ownShipChanged(a: OwnShipState, b: OwnShipState): boolean {
    return a.positionStale !== b.positionStale
      || a.orientationStale !== b.orientationStale
      || a.lastOrientation !== b.lastOrientation
      || a.headingTrue !== b.headingTrue
      || a.courseOverGroundTrue !== b.courseOverGroundTrue
      || a.speedOverGround !== b.speedOverGround
      || a.position?.latitude !== b.position?.latitude
      || a.position?.longitude !== b.position?.longitude;
  }

  private applyAisUpdate(update: AisUpdate): void {
    const track = this.resolveTrack(update);

    // A value Signal K times out comes with its old timestamp: it is no news of the target.
    if (update.value !== null) track.lastUpdateAt = update.timestampMs;
    if (update.path.startsWith('navigation.closestApproach.') && this.isVesselLike(track) && !track.closestApproach) {
      track.closestApproach = {};
    }

    switch (update.path) {
      case 'mmsi':
        track.mmsi = this.toStringOrUndefined(update.value) ?? track.mmsi;
        break;
      case 'name':
        track.name = this.toStringOrUndefined(update.value);
        break;
      case 'communication.callsignVhf':
        if (this.isVesselLike(track)) {
          track.callsign = this.toStringOrUndefined(update.value);
        }
        break;
      case 'navigation.destination':
      case 'navigation.destination.commonName':
        if (this.isVesselLike(track)) {
          track.destination = this.toStringOrUndefined(update.value);
        }
        break;
      case 'navigation.destination.eta':
        if (this.isVesselLike(track)) {
          track.eta = this.toStringOrUndefined(update.value);
        }
        break;
      case 'design.beam':
        if (this.isVesselLike(track)) {
          track.design = { ...(track.design ?? {}), beam: this.toNumberOrUndefined(update.value) };
        }
        break;
      case 'design.length.overall':
        if (this.isVesselLike(track)) {
          track.design = {
            ...(track.design ?? {}),
            length: { ...(track.design?.length ?? {}), overall: this.toNumberOrUndefined(update.value) }
          };
        }
        break;
      case 'design.length.hull':
        if (this.isVesselLike(track)) {
          track.design = {
            ...(track.design ?? {}),
            length: { ...(track.design?.length ?? {}), hull: this.toNumberOrUndefined(update.value) }
          };
        }
        break;
      case 'design.length.waterline':
        if (this.isVesselLike(track)) {
          track.design = {
            ...(track.design ?? {}),
            length: { ...(track.design?.length ?? {}), waterline: this.toNumberOrUndefined(update.value) }
          };
        }
        break;
      case 'design.draft.maximum':
        if (this.isVesselLike(track)) {
          track.design = {
            ...(track.design ?? {}),
            draft: { ...(track.design?.draft ?? {}), maximum: this.toNumberOrUndefined(update.value) }
          };
        }
        break;
      case 'design.draft.minimum':
        if (this.isVesselLike(track)) {
          track.design = {
            ...(track.design ?? {}),
            draft: { ...(track.design?.draft ?? {}), minimum: this.toNumberOrUndefined(update.value) }
          };
        }
        break;
      case 'design.draft.current':
        if (this.isVesselLike(track)) {
          track.design = {
            ...(track.design ?? {}),
            draft: { ...(track.design?.draft ?? {}), current: this.toNumberOrUndefined(update.value) }
          };
        }
        break;
      case 'design.draft.canoe':
        if (this.isVesselLike(track)) {
          track.design = {
            ...(track.design ?? {}),
            draft: { ...(track.design?.draft ?? {}), canoe: this.toNumberOrUndefined(update.value) }
          };
        }
        break;
      case 'registrations.imo':
        if (this.isVesselLike(track)) {
          track.imo = this.toStringOrUndefined(update.value);
        }
        break;
      case 'navigation.courseOverGroundTrue':
        if (this.isVesselLike(track)) {
          track.courseOverGroundTrue = this.toNumberOrUndefined(update.value);
        }
        break;
      case 'navigation.headingTrue':
        if (this.isVesselLike(track)) {
          track.headingTrue = this.toNumberOrUndefined(update.value);
        }
        break;
      case 'navigation.rateOfTurn':
        if (this.isVesselLike(track)) {
          track.rateOfTurn = this.toNumberOrUndefined(update.value);
        }
        break;
      case 'navigation.specialManeuver':
        if (this.isVesselLike(track)) {
          track.specialManeuver = this.toStringOrUndefined(update.value);
        }
        break;
      case 'navigation.speedOverGround':
        if (this.isVesselLike(track)) {
          track.speedOverGround = this.toNumberOrUndefined(update.value);
        }
        break;
      case 'navigation.state':
        if (this.isVesselLike(track)) {
          track.navState = this.toStringOrUndefined(update.value);
        }
        break;
      case 'sensors.ais.class':
        track.ais.class = this.normalizeAisClass(update.value);
        break;
      case 'sensors.ais.status':
        {
          const status = this.normalizeAisStatus(update.value);
          if (!status) break;
          if (status === 'remove') {
            this.removeTrack(track);
            return;
          }
          track.ais.status = status;
        }
        break;
      case 'navigation.position.latitude':
        {
          const latitude = this.toNumberOrUndefined(update.value);
          if (latitude === undefined) break;
          track.position = { ...(track.position ?? {}), latitude };
          track.lastPositionAt = update.timestampMs;
        }
        break;
      case 'navigation.position.longitude':
        {
          const longitude = this.toNumberOrUndefined(update.value);
          if (longitude === undefined) break;
          track.position = { ...(track.position ?? {}), longitude };
          track.lastPositionAt = update.timestampMs;
        }
        break;
      case 'navigation.position.altitude':
        {
          const altitude = this.toNumberOrUndefined(update.value);
          if (track.position) {
            track.position = { ...track.position, altitude };
          }
        }
        break;
      case 'navigation.position':
        {
          const position = this.readPositionValue(update.value);
          if (position) {
            track.position = position;
            track.lastPositionAt = update.timestampMs;
          }
        }
        break;
      case 'atonType.id':
        if (this.isAton(track)) {
          track.typeId = this.toNumberOrUndefined(update.value);
        }
        break;
      case 'atonType.name':
        if (this.isAton(track)) {
          track.typeName = this.toStringOrUndefined(update.value);
        }
        break;
      case 'virtual':
        if (this.isAton(track)) {
          track.virtual = Boolean(update.value);
        }
        break;
      case 'offPosition':
        if (this.isAton(track)) {
          track.offPosition = Boolean(update.value);
        }
        break;
      case 'design.aisShipType.id':
        if (this.isVesselLike(track)) {
          track.design = {
            ...(track.design ?? {}),
            aisShipType: { ...(track.design?.aisShipType ?? {}), id: this.toNumberOrUndefined(update.value) }
          };
        }
        break;
      case 'design.aisShipType.name':
        if (this.isVesselLike(track)) {
          track.design = {
            ...(track.design ?? {}),
            aisShipType: { ...(track.design?.aisShipType ?? {}), name: this.toStringOrUndefined(update.value) }
          };
        }
        break;
      case 'navigation.closestApproach.distance':
        if (this.isVesselLike(track) && track.closestApproach) {
          track.closestApproach.distance = this.toNumberOrUndefined(update.value);
        }
        break;
      case 'navigation.closestApproach.timeTo':
        if (this.isVesselLike(track) && track.closestApproach) {
          track.closestApproach.timeTo = this.toNumberOrUndefined(update.value);
        }
        break;
      case 'navigation.closestApproach.range':
        if (this.isVesselLike(track) && track.closestApproach) {
          track.closestApproach.range = this.toNumberOrUndefined(update.value);
        }
        break;
      case 'navigation.closestApproach.bearing':
        if (this.isVesselLike(track) && track.closestApproach) {
          track.closestApproach.bearing = this.toNumberOrUndefined(update.value);
        }
        break;
      case 'navigation.closestApproach.collisionRiskRating':
        if (this.isVesselLike(track) && track.closestApproach) {
          track.closestApproach.collisionRiskRating = this.toNumberOrUndefined(update.value);
        }
        break;
    }

    this.updateTargetsSignal();
  }

  private resolveTrack(update: AisUpdate): AisTrack {
    return this.tracks.get(update.context) ?? this.createTrack(update.context, update.type, update.timestampMs);
  }

  private createTrack(context: string, type: AisTargetType, timestampMs: number): AisTrack {
    const base = this.buildBaseTarget(context, type, timestampMs);
    let track: AisTrack;
    switch (type) {
      case 'vessel':
        track = { ...base, type: 'vessel', closestApproach: {} };
        break;
      case 'sar':
        track = { ...base, type: 'sar', closestApproach: {} };
        break;
      case 'aton':
        track = { ...base, type: 'aton' };
        break;
      case 'basestation':
      default:
        track = { ...base, type: 'basestation' };
        break;
    }

    this.tracks.set(context, track);
    this.enforceTargetCap();
    this.updateTargetsSignal();
    return track;
  }

  private removeTrack(track: AisTrack): void {
    this.tracks.delete(track.context);
    // Bounding this service's own track map doesn't help unless DataService's
    // path-keyed caches are pruned too - otherwise every distinct context ever
    // seen (e.g. a never-repeating AIS MMSI) is retained there forever.
    this.data.removePathsForContext(track.context);
    if (AIS_DEBUG) {
      console.debug('[AIS] removed', { id: track.id, mmsi: track.mmsi, status: track.ais.status });
    }
    this.updateTargetsSignal();
  }

  /** Removes the targets the paths belong to. */
  private removeTracksOf(paths: readonly string[]): void {
    const contexts = new Set(paths.map(path => this.matchAisContext(path)?.context));
    for (const context of contexts) {
      const track = context ? this.tracks.get(context) : undefined;
      if (track) this.removeTrack(track);
    }
  }

  private updateTargetsSignal(): void {
    this.targetsDirty$.next();
  }

  /**
   * Keep the retained target set within the hard cap by removing the oldest.
   * Single O(n) pass per removed target (no full sort/allocation) so it stays
   * cheap even under a high rate of new contexts.
   */
  private enforceTargetCap(): void {
    while (this.tracks.size > this.maxTargets) {
      let oldest: AisTrack | null = null;
      for (const track of this.tracks.values()) {
        if (!oldest || track.lastUpdateAt < oldest.lastUpdateAt) oldest = track;
      }
      if (!oldest) break;
      this.removeTrack(oldest);
    }
  }

  /** Remove targets not heard from within the TTL, then enforce the hard cap. */
  private evictStaleTracks(nowMs: number): void {
    const cutoff = nowMs - this.targetTtlMs;
    const stale: AisTrack[] = [];
    for (const track of this.tracks.values()) {
      if (track.lastUpdateAt < cutoff) stale.push(track);
    }
    for (const track of stale) this.removeTrack(track);
    this.enforceTargetCap();
  }

  private flushTargetsSignal(): void {
    const nextTargets = Array.from(this.tracks.values()).filter(track => Boolean(track.mmsi) || Boolean(track.position));
    const hasCollisionRiskData = nextTargets.some(track => {
      if (!this.isVesselLike(track)) return false;
      const closest = track.closestApproach ?? {};
      return Object.prototype.hasOwnProperty.call(closest, 'collisionRiskRating');
    });
    this._targets.set(nextTargets);
    this._hasCollisionRiskData.set(hasCollisionRiskData);
    if (AIS_DEBUG) {
      console.debug('[AIS] flush', { count: this.tracks.size });
    }
  }

  private normalizeAisClass(value: unknown): AisClass {
    const raw = typeof value === 'string' ? value.toUpperCase() : '';
    if (raw === 'A') return 'A';
    if (raw === 'B') return 'B';
    return undefined;
  }

  private normalizeAisStatus(value: unknown): AisStatus | undefined {
    if (value === null || value === undefined) return undefined;
    const normalized = String(value).toLowerCase();
    if (normalized === 'unconfirmed' || normalized === 'confirmed' || normalized === 'lost' || normalized === 'remove') {
      return normalized;
    }
    return undefined;
  }
  private toTimestampMs(value: Date | string | null | undefined): number {
    if (!value) return Date.now();
    const ts = value instanceof Date ? value.getTime() : Date.parse(value);
    return Number.isFinite(ts) ? ts : Date.now();
  }

  /** Undefined also for `null`, which Signal K sends for a value it does not have: `Number(null)` would make it 0. */
  private toNumberOrUndefined(value: unknown): number | undefined {
    if (value === null || value === undefined || value === '') return undefined;
    const num = Number(value);
    return Number.isFinite(num) ? num : undefined;
  }

  private toStringOrUndefined(value: unknown): string | undefined {
    if (value === null || value === undefined) return undefined;
    const str = String(value).trim();
    return str.length ? str : undefined;
  }

  private buildBaseTarget(
    context: string,
    type: AisTargetType,
    timestampMs: number
  ): AisTarget {
    return {
      id: context,
      context,
      type,
      ais: {
        class: undefined,
        status: 'unconfirmed'
      },
      position: undefined,
      lastUpdateAt: timestampMs,
      lastPositionAt: undefined
    };
  }

  private isVesselLike(track: AisTrack): track is AisVessel | AisSar {
    return track.type === 'vessel' || track.type === 'sar';
  }

  private isAton(track: AisTrack): track is AisAton {
    return track.type === 'aton';
  }

  private readPositionValue(value: unknown): Position | undefined {
    if (!value || typeof value !== 'object') return undefined;
    const latitude = this.toNumberOrUndefined((value as { latitude?: unknown }).latitude);
    const longitude = this.toNumberOrUndefined((value as { longitude?: unknown }).longitude);
    if (latitude === undefined || longitude === undefined) return undefined;
    const altitude = this.toNumberOrUndefined((value as { altitude?: unknown }).altitude);
    return { latitude, longitude, altitude };
  }
}
