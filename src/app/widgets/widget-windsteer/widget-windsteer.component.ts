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
  protected appWindSpeedUnit = signal('');
  protected trueWindAngle = signal(0);
  protected trueWindSpeed = signal(0);
  protected trueWindSpeedUnit = signal('');
  protected driftFlow = signal(0);
  protected driftSet = signal(0);
  protected waypointAngle = signal(0);
  protected driftUnit = signal('');
  protected depth = signal(0);
  protected depthUnit = signal('');
  protected speed = signal(0);
  protected speedUnit = signal('');
  /** 'SOG' when the speed path is speed over ground, else 'STW'. */
  protected speedLabel = signal('STW');
  protected historicalWindDirection: { timestamp: number; windDirection: number; }[] = [];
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

  /** Path keys and the flag that shows each element. */
  private readonly pathFlags: [string, WritableSignal<boolean>][] = [
    ['headingPath', this.hasHeading], ['courseOverGround', this.hasCOG], ['appWindAngle', this.hasAWA],
    ['appWindSpeed', this.hasAWS], ['trueWindAngle', this.hasTWA], ['trueWindSpeed', this.hasTWS], ['set', this.hasSet],
    ['drift', this.hasDrift], ['nextWaypointBearing', this.hasWPT], ['depthPath', this.hasDepth], ['speedPath', this.hasSpeed],
  ];
  private readonly pathSignatures = new Map<string, string>();

  private readonly DEG_EPSILON = 1;      // degrees
  private readonly SPEED_EPSILON = 0.1;  // knots

  constructor() {
    // Stable stream callbacks registered via effect; directive handles diffing
    effect(() => {
      const cfg = this.cfg();
      const paths = cfg.paths as IPathArray | undefined;
      untracked(() => {
        const symbol = (key: string) => this.unitsService.getSymbol(paths?.[key]?.convertUnitTo);
        this.appWindSpeedUnit.set(symbol('appWindSpeed'));
        this.trueWindSpeedUnit.set(symbol('trueWindSpeed'));
        this.driftUnit.set(symbol('drift'));
        this.depthUnit.set(symbol('depthPath'));
        this.speedUnit.set(symbol('speedPath'));
        this.speedLabel.set(/speedOverGround/i.test(paths?.['speedPath']?.path ?? '') ? 'SOG' : 'STW');
        // Hide an element only when its path or source changed: unchanged streams keep their
        // subscription and send nothing new, so their last value must stay shown.
        for (const [key, flag] of this.pathFlags) {
          const pathCfg = paths?.[key];
          const signature = `${pathCfg?.path ?? ''}|${pathCfg?.source ?? ''}|${pathCfg?.convertUnitTo ?? ''}`;
          if (this.pathSignatures.get(key) !== signature) flag.set(false);
          this.pathSignatures.set(key, signature);
        }
        this.registerStreams();
        this.stopWindSectors();
        this.startWindSectors();
      });
    });
  }

  // Stable callbacks -------------------------------------------------
  private onHeadingUpdate = (u: IPathUpdate) => {
    if (this.noData(u, this.hasHeading)) return;
    const next = normalizeAngle(this.getPathValueOrZero(u));
    if (!this.hasHeading() || this.angleDelta(this.currentHeading(), next) >= this.DEG_EPSILON) {
      this.currentHeading.set(next); this.hasHeading.set(true);
    }
  };
  private onCOGUpdate = (u: IPathUpdate) => {
    if (this.noData(u, this.hasCOG)) return;
    const next = normalizeAngle(this.getPathValueOrZero(u));
    if (!this.hasCOG() || this.angleDelta(this.courseOverGroundAngle(), next) >= this.DEG_EPSILON) {
      this.courseOverGroundAngle.set(next); this.hasCOG.set(true);
    }
  };
  private onDriftUpdate = (u: IPathUpdate) => {
    if (this.noData(u, this.hasDrift)) return;
    const next = this.getPathValueOrZero(u);
    if (!this.hasDrift() || Math.abs(this.driftFlow() - next) >= this.SPEED_EPSILON) {
      this.driftFlow.set(next); this.hasDrift.set(true);
    }
  };
  private onSetUpdate = (u: IPathUpdate) => {
    if (this.noData(u, this.hasSet)) return;
    const next = normalizeAngle(this.getPathValueOrZero(u));
    if (!this.hasSet() || this.angleDelta(this.driftSet(), next) >= this.DEG_EPSILON) {
      this.driftSet.set(next); this.hasSet.set(true);
    }
  };
  private onWaypointUpdate = (u: IPathUpdate) => {
    if (this.noData(u, this.hasWPT)) return;
    const raw = u.data.value;
    const next = normalizeAngle(raw);
    if (!this.hasWPT() || this.angleDelta(this.waypointAngle(), next) >= this.DEG_EPSILON) {
      this.waypointAngle.set(next); this.hasWPT.set(true);
    }
  };
  private onAppWindAngle = (u: IPathUpdate) => {
    if (this.noData(u, this.hasAWA)) return;
    const raw = this.getPathValueOrZero(u);
    const next = normalizeAngle(raw);
    if (!this.hasAWA() || this.angleDelta(this.appWindAngle(), next) >= this.DEG_EPSILON) {
      this.appWindAngle.set(next); this.hasAWA.set(true);
      const cfg = this.runtime.options();
      if (cfg?.windSectorEnable) this.addHistoricalWindDirection(normalizeAngle(raw));
    }
  };
  private onAppWindSpeed = (u: IPathUpdate) => {
    if (this.noData(u, this.hasAWS)) return;
    const next = this.getPathValueOrZero(u);
    if (!this.hasAWS() || Math.abs(this.appWindSpeed() - next) >= this.SPEED_EPSILON) {
      this.appWindSpeed.set(next); this.hasAWS.set(true);
    }
  };
  private onTrueWindSpeed = (u: IPathUpdate) => {
    if (this.noData(u, this.hasTWS)) return;
    const next = this.getPathValueOrZero(u);
    if (!this.hasTWS() || Math.abs(this.trueWindSpeed() - next) >= this.SPEED_EPSILON) {
      this.trueWindSpeed.set(next); this.hasTWS.set(true);
    }
  };
  private onTrueWindAngle = (u: IPathUpdate) => {
    if (this.noData(u, this.hasTWA)) return;
    const cfg = this.cfg();
    const path = ((cfg.paths as IPathArray | undefined)?.['trueWindAngle']?.path) || '';
    const base = computeTrueWindBaseAngle(path, this.getPathValueOrZero(u), this.currentHeading(), !!cfg?.compassModeEnabled);
    const next = normalizeAngle(base);
    if (!this.hasTWA() || this.angleDelta(this.trueWindAngle(), next) >= this.DEG_EPSILON) {
      this.trueWindAngle.set(next); this.hasTWA.set(true);
    }
  };

  private onDepth = (u: IPathUpdate) => {
    if (this.noData(u, this.hasDepth)) return;
    this.depth.set(u.data.value as number); this.hasDepth.set(true);
  };
  private onSpeed = (u: IPathUpdate) => {
    if (this.noData(u, this.hasSpeed)) return;
    this.speed.set(u.data.value as number); this.hasSpeed.set(true);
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
    this.windSamples = [];
    this.windMinDeque = [];
    this.windMaxDeque = [];
    this.windSampleIndex = 0;
    this.lastUnwrapped = null;
    this.lastSector = {};

    if (!this.cfg().windSectorEnable) {
      this.trueWindMinHistoric.set(undefined);
      this.trueWindMidHistoric.set(undefined);
      this.trueWindMaxHistoric.set(undefined);
      this.lastSector = {};
      return;
    }

    this.windSectorObservableSub = interval(1000).subscribe(() => {
      this.historicalCleanup();
    });
  }

  private addHistoricalWindDirection(absAngle: number) {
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
  }

  private historicalCleanup() {
    if (!this.cfg().windSectorEnable) return;
    const cutoff = Date.now() - (this.cfg().windSectorWindowSeconds ?? 5) * 1000;
    while (this.windSamples.length && this.windSamples[0].t < cutoff) {
      const removed = this.windSamples.shift();
      if (!removed) break;
      if (this.windMinDeque.length && this.windMinDeque[0].i === removed.i) this.windMinDeque.shift();
      if (this.windMaxDeque.length && this.windMaxDeque[0].i === removed.i) this.windMaxDeque.shift();
    }

    if (!this.windSamples.length || !this.windMinDeque.length || !this.windMaxDeque.length) {
      if (this.trueWindMinHistoric() !== undefined || this.trueWindMidHistoric() !== undefined || this.trueWindMaxHistoric() !== undefined) {
        this.trueWindMinHistoric.set(undefined);
        this.trueWindMidHistoric.set(undefined);
        this.trueWindMaxHistoric.set(undefined);
        this.lastSector = {};
      }
      return;
    }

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

  private getPathValueOrZero(update: IPathUpdate): number {
    return update.data.value == null ? 0 : update.data.value;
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

function addHeadingDeg(h1: number, h2: number): number {
  let h3 = (h1 + h2) % 360;
  if (h3 < 0) h3 += 360;
  return h3;
}

/**
 * Resolves the base angle to display for the configured true-wind path.
 *
 * `angleTrueWater` / `angleTrueGround` are boat-relative (true wind ANGLE). In enhanced/compass
 * mode the dial rotates with heading, so for those paths the heading is added to convert the angle
 * into a compass-frame true wind DIRECTION before rendering. In simple (bow-fixed) mode the dial
 * does not rotate, so the angle must stay boat-relative - matching apparent wind - otherwise it is
 * displaced by the heading (#1066, #1063). Direction-style paths are always passed through unchanged.
 */
export function computeTrueWindBaseAngle(path: string, value: number, heading: number, compassModeEnabled: boolean): number {
  const isBoatRelativeTrueWind = path.includes('angleTrueWater') || path.includes('angleTrueGround');
  return isBoatRelativeTrueWind && compassModeEnabled ? addHeadingDeg(heading, value) : value;
}
