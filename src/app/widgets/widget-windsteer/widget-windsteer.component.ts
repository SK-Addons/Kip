import { Component, OnDestroy, WritableSignal, inject, input, effect, untracked, signal, computed } from '@angular/core';
import { Subscription, interval } from 'rxjs';
import type { IPathArray, IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import { SvgWindsteerComponent } from '../svg-windsteer/svg-windsteer.component';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { WidgetStreamsDirective } from '../../core/directives/widget-streams.directive';
import { IPathUpdate } from '../../core/services/data.service';
import { ITheme } from '../../core/services/app-service';
import { UnitsService } from '../../core/services/units.service';
import { angleTurn, normalizeAngle } from '../../core/utils/widget-tween.util';

@Component({
  selector: 'widget-wind-steer',
  templateUrl: './widget-windsteer.component.html',
  imports: [SvgWindsteerComponent]
})
export class WidgetWindComponent implements OnDestroy {
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  public static readonly DEFAULT_CONFIG: IWidgetSvcConfig = {
    supportAutomaticHistoricalSeries: false,
    filterSelfPaths: true,
    paths: {
      headingPath: {
        description: 'True Heading',
        path: 'self.navigation.headingTrue',
        source: 'default',
        pathType: 'number',
        isPathConfigurable: true,
        pathRequired: false,
        showPathSkUnitsFilter: false,
        pathSkUnitsFilter: 'rad',
        convertUnitTo: 'deg',
        showConvertUnitTo: false,
        sampleTime: 1000
      },
      appWindAngle: {
        description: 'Apparent Wind Angle',
        path: 'self.environment.wind.angleApparent',
        source: 'default',
        pathType: 'number',
        isPathConfigurable: true,
        pathRequired: false,
        showPathSkUnitsFilter: false,
        pathSkUnitsFilter: 'rad',
        convertUnitTo: 'deg',
        showConvertUnitTo: false,
        sampleTime: 1000
      },
      appWindSpeed: {
        description: 'Apparent Wind Speed',
        path: 'self.environment.wind.speedApparent',
        source: 'default',
        pathType: 'number',
        isPathConfigurable: true,
        pathRequired: false,
        showPathSkUnitsFilter: false,
        pathSkUnitsFilter: 'm/s',
        convertUnitTo: 'knots',
        sampleTime: 1000
      },
      trueWindAngle: {
        description: 'True Wind Angle',
        path: 'self.environment.wind.angleTrueWater',
        source: 'default',
        pathType: 'number',
        isPathConfigurable: true,
        pathRequired: false,
        showPathSkUnitsFilter: false,
        pathSkUnitsFilter: 'rad',
        convertUnitTo: 'deg',
        showConvertUnitTo: false,
        sampleTime: 1000
      },
      trueWindSpeed: {
        description: 'True Wind Speed',
        path: 'self.environment.wind.speedTrue',
        source: 'default',
        pathType: 'number',
        isPathConfigurable: true,
        pathRequired: false,
        showPathSkUnitsFilter: false,
        pathSkUnitsFilter: 'm/s',
        convertUnitTo: 'knots',
        sampleTime: 1000
      },
      courseOverGround: {
        description: 'True Course Over Ground',
        path: 'self.navigation.courseOverGroundTrue',
        source: 'default',
        pathType: 'number',
        isPathConfigurable: true,
        pathRequired: false,
        showPathSkUnitsFilter: false,
        pathSkUnitsFilter: 'rad',
        showConvertUnitTo: false,
        convertUnitTo: 'deg',
        sampleTime: 1000
      },
      nextWaypointBearing: {
        description: 'Next Waypoint True Bearing',
        path: 'self.navigation.course.calcValues.bearingTrue',
        source: 'default',
        pathType: 'number',
        isPathConfigurable: false,
        pathRequired: false,
        showPathSkUnitsFilter: false,
        pathSkUnitsFilter: 'rad',
        convertUnitTo: 'deg',
        showConvertUnitTo: false,
        sampleTime: 1000
      },
      set: {
        description: 'True Drift Set',
        path: 'self.environment.current.setTrue',
        source: 'default',
        pathType: 'number',
        isPathConfigurable: true,
        pathRequired: false,
        showPathSkUnitsFilter: false,
        pathSkUnitsFilter: 'rad',
        convertUnitTo: 'deg',
        showConvertUnitTo: false,
        sampleTime: 1000
      },
      drift: {
        description: 'Drift Speed Impact',
        path: 'self.environment.current.drift',
        source: 'default',
        pathType: 'number',
        isPathConfigurable: true,
        pathRequired: false,
        showPathSkUnitsFilter: false,
        pathSkUnitsFilter: 'm/s',
        convertUnitTo: 'knots',
        sampleTime: 1000
      },
      depthPath: {
        description: 'Depth',
        path: 'self.environment.depth.belowTransducer',
        source: 'default',
        pathType: 'number',
        isPathConfigurable: true,
        pathRequired: false,
        showPathSkUnitsFilter: false,
        pathSkUnitsFilter: 'm',
        convertUnitTo: 'm',
        sampleTime: 1000
      },
      speedPath: {
        description: 'Boat Speed (STW or SOG)',
        path: 'self.navigation.speedThroughWater',
        source: 'default',
        pathType: 'number',
        isPathConfigurable: true,
        pathRequired: false,
        showPathSkUnitsFilter: false,
        pathSkUnitsFilter: 'm/s',
        convertUnitTo: 'knots',
        sampleTime: 1000
      }
    },
    compassModeEnabled: true,
    windSectorEnable: true,
    windSectorWindowSeconds: 5,
    laylineEnable: true,
    laylineAngle: 40,
    waypointEnable: true,
    courseOverGroundEnable: true,
    driftEnable: true,
    awsEnable: true,
    twsEnable: true,
    depthEnable: true,
    speedEnable: true,
    twaEnable: true,
    sailSetupEnable: false,
    enableTimeout: false,
    dataTimeout: 5
  };

  public readonly runtime = inject(WidgetRuntimeDirective); // accessed in template
  private readonly stream = inject(WidgetStreamsDirective);
  private readonly unitsService = inject(UnitsService);
  protected readonly cfg = computed<IWidgetSvcConfig>(() => this.runtime.options() ?? WidgetWindComponent.DEFAULT_CONFIG);
  protected readonly compassModeEnabledValue = computed(() => this.cfg().compassModeEnabled ?? false);
  protected readonly courseOverGroundEnabledValue = computed(() => this.cfg().courseOverGroundEnable ?? false);
  protected readonly twsEnabledValue = computed(() => this.cfg().twsEnable ?? false);
  protected readonly twaEnabledValue = computed(() => this.cfg().twaEnable ?? false);
  protected readonly awsEnabledValue = computed(() => this.cfg().awsEnable ?? false);
  protected readonly depthEnabledValue = computed(() => this.cfg().depthEnable ?? true);
  protected readonly speedEnabledValue = computed(() => this.cfg().speedEnable ?? true);
  protected readonly laylineAngleValue = computed(() => this.cfg().laylineAngle ?? 40);
  protected readonly closeHauledLineEnabledValue = computed(() => this.cfg().laylineEnable ?? false);
  protected readonly windSectorEnabledValue = computed(() => this.cfg().windSectorEnable ?? false);
  protected readonly driftEnabledValue = computed(() => this.cfg().driftEnable ?? false);
  protected readonly waypointEnabledValue = computed(() => this.cfg().waypointEnable ?? false);

  // Removed local registeredPaths guard; rely on WidgetStreamsDirective diff + idempotent observe() with stable callbacks

  protected readonly hasHeading = signal(false);
  protected readonly hasCOG = signal(false);
  protected readonly hasAWA = signal(false);
  protected readonly hasAWS = signal(false);
  protected readonly hasTWA = signal(false);
  protected readonly hasTWS = signal(false);
  protected readonly hasSet = signal(false);
  protected readonly hasDrift = signal(false);
  protected readonly hasWPT = signal(false);
  protected readonly hasDepth = signal(false);
  protected readonly hasSpeed = signal(false);

  protected currentHeading = signal(0);
  protected courseOverGroundAngle = signal(0);
  protected appWindAngle = signal(0);
  protected appWindSpeed = signal(0);
  /** True wind as received: an angle to the bow or a compass direction, as the path gives it. */
  private readonly trueWindAngle = signal(0);
  protected trueWindSpeed = signal(0);
  protected driftFlow = signal(0);
  protected driftSet = signal(0);
  protected waypointAngle = signal(0);
  protected depth = signal(0);
  protected speed = signal(0);
  private readonly paths = computed(() => this.cfg().paths as IPathArray | undefined);
  private readonly trueWindPath = computed(() => this.paths()?.['trueWindAngle']?.path ?? '');
  protected readonly trueWindBowAngle = computed(() => trueWindToBow(this.trueWindPath(), this.trueWindAngle(), this.currentHeading()));
  /** A true wind given as a compass direction needs the heading too. */
  protected readonly hasTrueWindBowAngle = computed(() => this.hasTWA() && (this.hasHeading() || !isCompassDirection(this.trueWindPath())));
  /** Short unit symbols of the paths, e.g. 'kn'. */
  protected readonly appWindSpeedUnit = computed(() => this.symbol('appWindSpeed'));
  protected readonly trueWindSpeedUnit = computed(() => this.symbol('trueWindSpeed'));
  protected readonly driftUnit = computed(() => this.symbol('drift'));
  protected readonly depthUnit = computed(() => this.symbol('depthPath'));
  protected readonly speedUnit = computed(() => this.symbol('speedPath'));
  /** 'SOG' when the speed path is speed over ground, else 'STW'. */
  protected readonly speedLabel = computed(() => /speedOverGround/i.test(this.paths()?.['speedPath']?.path ?? '') ? 'SOG' : 'STW');
  protected trueWindMinHistoric = signal<number | undefined>(undefined);
  protected trueWindMidHistoric = signal<number | undefined>(undefined);
  protected trueWindMaxHistoric = signal<number | undefined>(undefined);

  private windSectorObservableSub: Subscription | null = null;

  private windSamples: { t: number; u: number; i: number }[] = [];
  private windMinDeque: { i: number; u: number }[] = [];
  private windMaxDeque: { i: number; u: number }[] = [];
  private windSampleIndex = 0;
  private lastUnwrapped: number | null = null;
  private lastSector: { min?: number; mid?: number; max?: number } = {};

  private readonly DEG_EPSILON = 1;      // degrees
  private readonly SPEED_EPSILON = 0.1;  // knots

  constructor() {
    // Stable stream callbacks registered via effect; directive handles diffing
    effect(() => {
      this.cfg();
      untracked(() => {
        this.registerStreams();
        this.stopWindSectors();
        this.startWindSectors();
      });
    });
  }

  private symbol(key: string): string {
    return this.unitsService.getSymbol(this.paths()?.[key]?.convertUnitTo);
  }

  // Stable callbacks -------------------------------------------------
  private onHeadingUpdate = (u: IPathUpdate) => {
    if (this.noData(u, this.hasHeading)) return;
    const next = normalizeAngle(u.data.value);
    if (!this.hasHeading() || this.angleDelta(this.currentHeading(), next) >= this.DEG_EPSILON) {
      this.currentHeading.set(next); this.hasHeading.set(true);
    }
  };
  private onCOGUpdate = (u: IPathUpdate) => {
    if (this.noData(u, this.hasCOG)) return;
    const next = normalizeAngle(u.data.value);
    if (!this.hasCOG() || this.angleDelta(this.courseOverGroundAngle(), next) >= this.DEG_EPSILON) {
      this.courseOverGroundAngle.set(next); this.hasCOG.set(true);
    }
  };
  private onDriftUpdate = (u: IPathUpdate) => {
    if (this.noData(u, this.hasDrift)) return;
    const next = u.data.value;
    if (!this.hasDrift() || Math.abs(this.driftFlow() - next) >= this.SPEED_EPSILON) {
      this.driftFlow.set(next); this.hasDrift.set(true);
    }
  };
  private onSetUpdate = (u: IPathUpdate) => {
    if (this.noData(u, this.hasSet)) return;
    const next = normalizeAngle(u.data.value);
    if (!this.hasSet() || this.angleDelta(this.driftSet(), next) >= this.DEG_EPSILON) {
      this.driftSet.set(next); this.hasSet.set(true);
    }
  };
  private onWaypointUpdate = (u: IPathUpdate) => {
    if (this.noData(u, this.hasWPT)) return;
    const next = normalizeAngle(u.data.value);
    if (!this.hasWPT() || this.angleDelta(this.waypointAngle(), next) >= this.DEG_EPSILON) {
      this.waypointAngle.set(next); this.hasWPT.set(true);
    }
  };
  private onAppWindAngle = (u: IPathUpdate) => {
    if (this.noData(u, this.hasAWA)) {
      this.clearWindHistory();
      return;
    }
    const next = normalizeAngle(u.data.value);
    if (!this.hasAWA() || this.angleDelta(this.appWindAngle(), next) >= this.DEG_EPSILON) {
      this.appWindAngle.set(next); this.hasAWA.set(true);
      this.addHistoricalWindDirection(next);
    }
  };
  private onAppWindSpeed = (u: IPathUpdate) => {
    if (this.noData(u, this.hasAWS)) return;
    const next = u.data.value;
    if (!this.hasAWS() || Math.abs(this.appWindSpeed() - next) >= this.SPEED_EPSILON) {
      this.appWindSpeed.set(next); this.hasAWS.set(true);
    }
  };
  private onTrueWindSpeed = (u: IPathUpdate) => {
    if (this.noData(u, this.hasTWS)) return;
    const next = u.data.value;
    if (!this.hasTWS() || Math.abs(this.trueWindSpeed() - next) >= this.SPEED_EPSILON) {
      this.trueWindSpeed.set(next); this.hasTWS.set(true);
    }
  };
  private onTrueWindAngle = (u: IPathUpdate) => {
    if (this.noData(u, this.hasTWA)) return;
    const next = normalizeAngle(u.data.value);
    if (!this.hasTWA() || this.angleDelta(this.trueWindAngle(), next) >= this.DEG_EPSILON) {
      this.trueWindAngle.set(next); this.hasTWA.set(true);
    }
  };

  private onDepth = (u: IPathUpdate) => {
    if (this.noData(u, this.hasDepth)) return;
    const next = u.data.value as number;
    if (!this.hasDepth() || Math.abs(this.depth() - next) >= this.SPEED_EPSILON) {
      this.depth.set(next); this.hasDepth.set(true);
    }
  };
  private onSpeed = (u: IPathUpdate) => {
    if (this.noData(u, this.hasSpeed)) return;
    const next = u.data.value as number;
    if (!this.hasSpeed() || Math.abs(this.speed() - next) >= this.SPEED_EPSILON) {
      this.speed.set(next); this.hasSpeed.set(true);
    }
  };

  private registerStreams() {
    const cfg = this.runtime.options();
    if (!cfg) return;
    this.stream.observe('headingPath', this.onHeadingUpdate);
    this.stream.observe('courseOverGround', this.onCOGUpdate);
    this.stream.observe('drift', this.onDriftUpdate);
    this.stream.observe('set', this.onSetUpdate);
    this.stream.observe('nextWaypointBearing', this.onWaypointUpdate);
    this.stream.observe('appWindAngle', this.onAppWindAngle);
    this.stream.observe('appWindSpeed', this.onAppWindSpeed);
    this.stream.observe('trueWindSpeed', this.onTrueWindSpeed);
    this.stream.observe('trueWindAngle', this.onTrueWindAngle);
    this.stream.observe('depthPath', this.onDepth);
    this.stream.observe('speedPath', this.onSpeed);
  }

  ngOnDestroy() {
    this.stopWindSectors();
  }

  private startWindSectors() {
    this.clearWindHistory();
    if (!this.cfg().windSectorEnable) return;

    if (this.hasAWA()) this.addHistoricalWindDirection(this.appWindAngle());
    this.windSectorObservableSub = interval(1000).subscribe(() => {
      this.historicalCleanup();
    });
  }

  /** Forgets the wind history: the sectors are hidden until the next apparent wind angle. */
  private clearWindHistory() {
    this.windSamples = [];
    this.windMinDeque = [];
    this.windMaxDeque = [];
    this.windSampleIndex = 0;
    this.lastUnwrapped = null;
    this.lastSector = {};
    this.trueWindMinHistoric.set(undefined);
    this.trueWindMidHistoric.set(undefined);
    this.trueWindMaxHistoric.set(undefined);
  }

  private addHistoricalWindDirection(absAngle: number) {
    if (!this.cfg().windSectorEnable) return;
    const now = Date.now();
    const u = this.unwrapAngle(absAngle);
    const i = this.windSampleIndex++;
    this.windSamples.push({ t: now, u, i });
    while (this.windMinDeque.length && this.windMinDeque[this.windMinDeque.length - 1].u >= u) {
      this.windMinDeque.pop();
    }
    this.windMinDeque.push({ i, u });
    while (this.windMaxDeque.length && this.windMaxDeque[this.windMaxDeque.length - 1].u <= u) {
      this.windMaxDeque.pop();
    }
    this.windMaxDeque.push({ i, u });
    this.historicalCleanup();
  }

  /**
   * Drops the angles older than the sector duration, then updates the sectors. A sample is a change of angle:
   * the wind keeps it until the next one, so it only is too old when the next one is.
   */
  private historicalCleanup() {
    const cutoff = Date.now() - (this.cfg().windSectorWindowSeconds ?? 5) * 1000;
    while (this.windSamples.length > 1 && this.windSamples[1].t < cutoff) {
      const removed = this.windSamples.shift();
      if (!removed) break;
      if (this.windMinDeque.length && this.windMinDeque[0].i === removed.i) this.windMinDeque.shift();
      if (this.windMaxDeque.length && this.windMaxDeque[0].i === removed.i) this.windMaxDeque.shift();
    }

    if (!this.windMinDeque.length || !this.windMaxDeque.length) return;

    const minU = this.windMinDeque[0].u;
    const maxU = this.windMaxDeque[0].u;
    const midU = (minU + maxU) / 2;
    const nextMin = normalizeAngle(minU);
    const nextMid = normalizeAngle(midU);
    const nextMax = normalizeAngle(maxU);
    const prevMin = this.lastSector.min;
    const prevMid = this.lastSector.mid;
    const prevMax = this.lastSector.max;
    const changed =
      prevMin === undefined || this.angleDelta(prevMin, nextMin) >= this.DEG_EPSILON ||
      prevMid === undefined || this.angleDelta(prevMid, nextMid) >= this.DEG_EPSILON ||
      prevMax === undefined || this.angleDelta(prevMax, nextMax) >= this.DEG_EPSILON;
    if (changed) {
      this.trueWindMinHistoric.set(nextMin);
      this.trueWindMidHistoric.set(nextMid);
      this.trueWindMaxHistoric.set(nextMax);
      this.lastSector = { min: nextMin, mid: nextMid, max: nextMax };
    }
  }

  /** A null value means the source stopped publishing: hide that element until data returns. */
  private noData(update: IPathUpdate, available: WritableSignal<boolean>): boolean {
    if (update.data.value != null) return false;
    available.set(false);
    return true;
  }

  private stopWindSectors() {
    this.windSectorObservableSub?.unsubscribe();
  }

  private unwrapAngle(a: number): number {
    if (this.lastUnwrapped == null) {
      this.lastUnwrapped = a;
      return a;
    }
    const last = this.lastUnwrapped;
    const lastMod = normalizeAngle(last);
    const diff = angleTurn(lastMod, a);
    const u = last + diff;
    this.lastUnwrapped = u;
    return u;
  }

  /** Size of the shortest turn between two angles, 0-180. */
  private angleDelta(from: number, to: number): number { return Math.abs(angleTurn(from, to)); }

}

/** Signal K names tell the two kinds of true wind apart: `direction...` is a compass direction, others are angles to the bow. */
function isCompassDirection(path: string): boolean {
  return /direction/i.test(path);
}

/**
 * The true wind as an angle to the bow, where its marker is drawn.
 *
 * For a compass direction (`directionTrue`, `directionMagnetic`), it is what is left after the heading. Others,
 * such as `angleTrueWater` and `angleTrueGround`, already are angles to the bow: the heading has no part in
 * them (#1066, #1063).
 *
 * @param path Signal K path of the true wind.
 * @param value Value of the path, in degrees.
 * @param heading Heading of the boat, in degrees.
 * @returns The angle to the bow, in degrees.
 * @example
 * trueWindToBow('self.environment.wind.directionTrue', 135, 90); // 45
 */
export function trueWindToBow(path: string, value: number, heading: number): number {
  return isCompassDirection(path) ? normalizeAngle(value - heading) : value;
}
