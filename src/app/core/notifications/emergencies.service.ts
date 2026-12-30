import { computed, effect, inject, Injector, Service, signal, untracked, type Signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { isEqual } from 'lodash-es';
import { of, switchMap, throttleTime } from 'rxjs';
import { AisProcessingService, type AisTrack } from '../data/ais-processing.service';
import { DataService } from '../data/data.service';
import { SignalKDeltaService } from '../signalk/signalk-delta.service';
import { isPosition, type GeoPosition } from '../utils/geo.util';
import {
  beaconOf, CALL_TOLERANCE_MS, emergencySource, emergencyType, ownPosition, timeFromCall, vesselIdentity, wayTo, type IEmergency, type IVesselIdentity
} from './emergency';
import { isEmergency, isOwn, keyOf, NotificationsService, type INotification } from './notifications.service';

/** What our boat's sensors say, for its own emergencies. Null for what it does not have, or that Signal K timed out. */
export interface IOwnSituation {
  /** Course and speed over ground: degrees, m/s. */
  course: number | null;
  speed: number | null;
  /** In degrees, to starboard when it is positive. */
  heel: number | null;
  /** In metres. */
  depth: number | null;
  /** The true wind: where it comes from in degrees, m/s. */
  windDirection: number | null;
  windSpeed: number | null;
}

const NO_TARGETS: readonly AisTrack[] = [];
const DEGREES = 180 / Math.PI;
/** How often a measurement may change what the cards show, as for the AIS data: a sensor can send tens of values a second. */
const THROTTLE_MS = 250;

/**
 * The emergencies, with what KIP adds to them from the live data (`notifications-scenarios.md`, section 3): where, which
 * way, how far, how long, and who speaks. Apart from `NotificationsService`, which only keeps what arrived and sounds it:
 * an alarm never waits for a calculation.
 *
 * It lives with the session, as it keeps the position of a call when it arrives. It reads the live data only while there is
 * an emergency.
 *
 * @example const { emergencies, ownSituation } = inject(EmergenciesService);
 */
@Service({ autoProvided: false })
export class EmergenciesService {
  private readonly injector = inject(Injector);
  private readonly data = inject(DataService);
  private readonly notifications = inject(NotificationsService);

  private readonly items = computed(() => this.notifications.shown().filter(isEmergency), { equal: isEqual });
  private readonly active = computed(() => this.items().length > 0);
  private readonly active$ = toObservable(this.active);
  /** A vessel lost someone, even while the emergencies are disabled: where it was must be known. */
  private readonly hasCall = computed(() => this.notifications.receivedEmergencies().some(isCallOfVessel));
  /** The AIS data starts to be read with the first emergency: it takes work on a boat that shows no radar. */
  private readonly ais = computed(() => this.active() || this.hasCall() ? untracked(() => this.injector.get(AisProcessingService)) : null);
  private readonly targets = computed(() => this.ais()?.targets() ?? NO_TARGETS);
  private readonly ownShip = computed(() => this.ais()?.ownShip() ?? {});

  private readonly roll = this.live('navigation.attitude.roll');
  private readonly depthBelowSurface = this.live('environment.depth.belowSurface');
  private readonly depthBelowTransducer = this.live('environment.depth.belowTransducer');
  private readonly windDirection = this.live('environment.wind.directionTrue');
  private readonly windSpeed = this.live('environment.wind.speedTrue');
  private readonly name = this.live('name');
  private readonly callsign = this.live('communication.callsignVhf');
  private readonly mmsi = this.live('mmsi');
  private readonly shipType = this.live('design.aisShipType.name');
  private readonly length = this.live('design.length.overall');

  /** Where a vessel was when it lost someone, by call: its later positions replace it in Signal K. */
  private readonly calls = signal<Readonly<Record<string, ICall>>>({}, { equal: isEqual });

  /** What our boat's sensors say now. */
  public readonly ownSituation = computed<IOwnSituation>(() => {
    const { courseOverGroundTrue, speedOverGround } = this.ownShip();
    return {
      course: degrees(courseOverGroundTrue),
      speed: speedOverGround ?? null,
      heel: degrees(numberOf(this.roll())),
      depth: numberOf(this.depthBelowSurface()) ?? numberOf(this.depthBelowTransducer()),
      windDirection: degrees(numberOf(this.windDirection())),
      windSpeed: numberOf(this.windSpeed())
    };
  }, { equal: isEqual });

  /** What our boat says of itself. */
  private readonly ownIdentity = computed<IVesselIdentity>(() => ({
    name: textOf(this.name()), callsign: textOf(this.callsign()), mmsi: textOf(this.mmsi()), type: textOf(this.shipType()), length: numberOf(this.length())
  }));

  /** The emergencies the panel shows, those of the other vessels too, in the order they came. */
  public readonly emergencies = computed<readonly IEmergency[]>(() => this.items().map(item => this.describe(item)), { equal: isEqual });

  constructor() {
    // At once: a browser delays effects while KIP is hidden, and the vessel's next position replaces the one of the call.
    // `NotificationsService`, created before, has the message already.
    inject(SignalKDeltaService).subscribeNotificationsUpdates().pipe(takeUntilDestroyed()).subscribe(() => this.keepCalls());
    // The position can come after the call.
    effect(() => this.keepCalls());
  }

  private describe(item: INotification): IEmergency {
    const source = emergencySource(item);
    const type = emergencyType(item);
    const target = this.targetOf(item);
    const isCall = isCallOfVessel(item);
    const isSilent = !isCall && source !== 'own' && target?.ais.status === 'lost';
    const lastKnown = isCall || isSilent;
    const position = isCall ? this.calls()[callKey(item)]?.position ?? null
      : source === 'own' ? ownPosition(this.ownShip())
      : isPosition(target?.position) ? coordinates(target.position) : null;
    return {
      item, type, source, position, lastKnown,
      positionAt: isCall || source === 'own' || !position ? null : target?.lastPositionAt ?? null,
      vessel: source === 'own' ? this.ownIdentity() : { ...vesselIdentity(item.context, target), ...(source === 'beacon' && { mmsi: beaconOf(item) }) },
      // Our own boat is where we are.
      ...wayTo(this.ownShip(), source === 'own' && !lastKnown ? null : position)
    };
  }

  /** The other vessel, or the beacon, in the AIS data; undefined for our boat. */
  private targetOf(item: INotification): AisTrack | undefined {
    const beacon = beaconOf(item);
    if (!beacon && isOwn(item)) return undefined;
    return beacon ? this.targets().find(({ context }) => context.endsWith(`:${beacon}`)) : this.targets().find(({ context }) => context === item.context);
  }

  /**
   * A call is known from its arrival, with its position, even while the emergencies are disabled in the settings: enabled
   * later, it must not take the present position for the one of the call.
   */
  private keepCalls(): void {
    const known = untracked(this.calls);
    this.calls.set(Object.fromEntries(this.notifications.receivedEmergencies().filter(isCallOfVessel).map(item => {
      const key = callKey(item);
      const call = known[key] ?? { position: null, gap: Infinity, seenAt: performance.now() };
      return [key, isOwn(item) ? this.withOwnPosition(call, item) : this.withTargetPosition(call, item)];
    })));
  }

  /** Our call: its own position, else ours when it arrived. */
  private withOwnPosition(call: ICall, { value: { position }, live }: INotification): ICall {
    if (isPosition(position)) return { ...call, position: coordinates(position) };
    if (call.position || !live || performance.now() - call.seenAt > CALL_TOLERANCE_MS) return call;
    return { ...call, position: ownPosition(this.ownShip()) };
  }

  /** Another vessel's call: its position with the nearest time. The time of the call must be sure. */
  private withTargetPosition(call: ICall, item: INotification): ICall {
    // The AIS data can come late, but not that late: it is no longer followed.
    if (performance.now() - call.seenAt > 2 * CALL_TOLERANCE_MS) return call;
    const target = this.targetOf(item);
    const gap = item.live || item.since === item.value.createdAt ? timeFromCall(target?.lastPositionAt, item.since) : null;
    return gap !== null && gap < call.gap && isPosition(target?.position) ? { ...call, position: coordinates(target.position), gap } : call;
  }

  /** The value of a path of our boat while there is an emergency; null for none, or once Signal K timed it out. */
  private live(path: string): Signal<unknown> {
    const update = toSignal(this.active$.pipe(
      switchMap(active => active ? this.data.readPath(`self.${path}`).pipe(throttleTime(THROTTLE_MS, undefined, { leading: true, trailing: true })) : of(null))
    ), { initialValue: null });
    return computed(() => {
      const latest = update();
      return !latest || latest.staleness.stale ? null : latest.data.value ?? null;
    });
  }
}

/** What KIP keeps of a vessel that lost someone. */
interface ICall {
  /** Where the vessel was. */
  position: Required<GeoPosition> | null;
  /** The time between the position and the call, in ms. */
  gap: number;
  /** When KIP saw the call, on the clock of the page. */
  seenAt: number;
}

/** Somebody fell from a vessel, ours or another: what matters is where it was then. A beacon says where the person is. */
function isCallOfVessel(item: INotification): boolean {
  return emergencyType(item) === 'mob' && emergencySource(item) !== 'beacon';
}

/** A call: the same path raised again later is another one. */
function callKey(item: INotification): string {
  return `${keyOf(item)} ${item.since}`;
}

function coordinates({ latitude, longitude }: Required<GeoPosition>): Required<GeoPosition> {
  return { latitude, longitude };
}

function numberOf(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function textOf(value: unknown): string | null {
  return typeof value === 'string' || typeof value === 'number' ? String(value).trim() || null : null;
}

function degrees(radians: number | null | undefined): number | null {
  return radians == null ? null : radians * DEGREES;
}
