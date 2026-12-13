import { Component, effect, signal, computed, inject, input, untracked, OnDestroy } from '@angular/core';
import { SvgRacesteerComponent } from '../svg-racesteer/svg-racesteer.component';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { WidgetStreamsDirective } from '../../core/directives/widget-streams.directive';
import { IWidgetSvcConfig, IPathArray } from '../../core/interfaces/widgets-interface';
import { ITheme } from '../../core/services/app-service';
import { UnitsService } from '../../core/services/units.service';
import { interval, Subscription } from 'rxjs';
import { normalizeAngle } from '../../core/utils/widget-tween.util';

interface IWindDirSample { timestamp: number; windDirection: number; }

@Component({
  selector: 'widget-racesteer',
  templateUrl: './widget-racesteer.component.html',
  styleUrls: ['./widget-racesteer.component.scss'],
  imports: [SvgRacesteerComponent]
})
export class WidgetRacesteerComponent implements OnDestroy {
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  // Static full default config
  public static readonly DEFAULT_CONFIG: IWidgetSvcConfig = {
    supportAutomaticHistoricalSeries: false,
    filterSelfPaths: true,
    paths: {
      headingPath: { description: 'True Heading', path: 'self.navigation.headingTrue', source: 'default', pathType: 'number', isPathConfigurable: true, pathSkUnitsFilter: 'rad', convertUnitTo: 'deg', sampleTime: 500 },
      tackTrue: { description: 'True Tack', path: 'self.performance.tackTrue', source: 'default', pathType: 'number', isPathConfigurable: false, pathRequired: true, pathSkUnitsFilter: 'rad', convertUnitTo: 'deg', sampleTime: 500 },
      polarSpeedRatio: { description: 'Polar Speed Ratio', path: 'self.performance.polarSpeedRatio', source: 'default', pathType: 'number', isPathConfigurable: false, pathRequired: false, convertUnitTo: 'ratio', sampleTime: 500 },
      boatSpeed: { description: 'Boat Speed', path: 'self.performance.boatSpeedDamped', source: 'default', pathType: 'number', isPathConfigurable: true, pathRequired: false, pathSkUnitsFilter: 'm/s', convertUnitTo: 'knots', sampleTime: 500 },
      targetAngle: { description: 'Target Angle', path: 'self.performance.targetAngle', source: 'default', pathType: 'number', isPathConfigurable: false, pathRequired: false, convertUnitTo: 'deg', sampleTime: 500 },
      optimalWindAngle: { description: 'Optimal Wind Angle', path: 'self.performance.optimumWindAngle', source: 'default', pathType: 'number', isPathConfigurable: false, pathRequired: false, convertUnitTo: 'deg', sampleTime: 500 },
      targetVMG: { description: 'Target Velocity Made Good', path: 'self.performance.targetVelocityMadeGood', source: 'default', pathType: 'number', isPathConfigurable: false, pathRequired: false, convertUnitTo: 'knots', sampleTime: 500 },
      VMG: { description: 'Velocity Made Good', path: 'self.performance.velocityMadeGood', source: 'default', pathType: 'number', isPathConfigurable: false, pathRequired: false, convertUnitTo: 'knots', sampleTime: 500 },
      appWindAngle: { description: 'Apparent Wind Angle', path: 'self.environment.wind.angleApparent', source: 'default', pathType: 'number', isPathConfigurable: true, pathSkUnitsFilter: 'rad', convertUnitTo: 'deg', sampleTime: 500 },
      trueWindAngle: { description: 'True Wind Angle', path: 'self.environment.wind.angleTrueWater', source: 'default', pathType: 'number', isPathConfigurable: true, pathRequired: false, pathSkUnitsFilter: 'rad', convertUnitTo: 'deg', sampleTime: 500 },
      trueWindSpeed: { description: 'True Wind Speed', path: 'self.environment.wind.speedTrue', source: 'default', pathType: 'number', isPathConfigurable: true, pathRequired: false, pathSkUnitsFilter: 'm/s', convertUnitTo: 'knots', sampleTime: 500 },
      nextWaypointBearing: { description: 'Next Waypoint True Bearing', path: 'self.navigation.course.calcValues.bearingTrue', source: 'default', pathType: 'number', isPathConfigurable: true, pathRequired: false, pathSkUnitsFilter: 'rad', convertUnitTo: 'deg', sampleTime: 500 },
      vmgToWaypoint: { description: 'Velocity Made Good to Waypoint', path: 'self.performance.velocityMadeGoodToWaypoint', source: 'default', pathType: 'number', isPathConfigurable: false, pathRequired: false, convertUnitTo: 'knots', sampleTime: 500 },
      set: { description: 'True Drift Set', path: 'self.environment.current.setTrue', source: 'default', pathType: 'number', isPathConfigurable: true, pathRequired: false, pathSkUnitsFilter: 'rad', convertUnitTo: 'deg', sampleTime: 500 },
      drift: { description: 'Drift Speed Impact', path: 'self.environment.current.drift', source: 'default', pathType: 'number', isPathConfigurable: true, pathRequired: false, pathSkUnitsFilter: 'm/s', convertUnitTo: 'knots', sampleTime: 500 }
    },
    windSectorEnable: true,
    windSectorWindowSeconds: 5,
    laylineEnable: true,
    laylineAngle: 40,
    waypointEnable: true,
    driftEnable: true,
    twsEnable: true,
    speedEnable: true,
    tackEnable: true,
    waypointVmgEnable: true,
    sailSetupEnable: false,
    enableTimeout: false,
    dataTimeout: 5
  };

  // Injected directives
  protected readonly runtime = inject(WidgetRuntimeDirective);
  private readonly streams = inject(WidgetStreamsDirective);
  private readonly unitsService = inject(UnitsService);

  // Signals for display state
  protected readonly currentHeading = signal(0);

  protected readonly trueWindAngle = signal(0);
  /** Null until the path sends a value: the corner then shows '--'. */
  protected readonly trueWindSpeed = signal<number | null>(null);
  protected readonly driftFlow = signal(0);
  protected readonly driftSet = signal(0);
  /** True waypoint bearing, 0-359; null without a waypoint. */
  protected readonly waypointBearing = signal<number | null>(null);
  protected readonly vmgToWaypoint = signal<number | null>(null);
  protected readonly tackTrue = signal(0);
  protected readonly polarSpeedRatio = signal(0);
  protected readonly boatSpeed = signal<number | null>(null);
  protected readonly targetAngle = signal(0);
  protected readonly optimalWindAngle = signal(0);
  protected readonly targetVMG = signal(0);
  protected readonly VMG = signal(0);
  /** Wind sector bounds over the window; undefined (sectors hidden) until wind samples arrive. */
  protected readonly trueWindMinHistoric = signal<number | undefined>(undefined);
  protected readonly trueWindMidHistoric = signal<number | undefined>(undefined);
  protected readonly trueWindMaxHistoric = signal<number | undefined>(undefined);
  /** Wind directions are AWA + heading: no sample is kept before the heading is known. */
  private headingReceived = false;
  protected readonly normalizedConfig = computed<IWidgetSvcConfig>(() => this.runtime.options() ?? WidgetRacesteerComponent.DEFAULT_CONFIG);
  protected readonly driftEnabledValue = computed<boolean>(() => this.normalizedConfig().driftEnable ?? false);
  protected readonly waypointEnabledValue = computed<boolean>(() => this.normalizedConfig().waypointEnable ?? false);
  protected readonly twsEnabledValue = computed<boolean>(() => this.normalizedConfig().twsEnable ?? true);
  protected readonly speedEnabledValue = computed<boolean>(() => this.normalizedConfig().speedEnable ?? true);
  protected readonly tackEnabledValue = computed<boolean>(() => this.normalizedConfig().tackEnable ?? true);
  protected readonly waypointVmgEnabledValue = computed<boolean>(() => this.normalizedConfig().waypointVmgEnable ?? true);
  protected readonly laylineEnabledValue = computed<boolean>(() => this.normalizedConfig().laylineEnable ?? true);
  protected readonly windSectorEnabledValue = computed<boolean>(() => this.normalizedConfig().windSectorEnable ?? true);

  /** Short unit symbols of the paths, e.g. 'kn'. */
  private readonly paths = computed(() => this.normalizedConfig().paths as IPathArray | undefined);
  protected readonly trueWindSpeedUnit = computed(() => this.symbol('trueWindSpeed'));
  protected readonly vmgUnit = computed(() => this.symbol('targetVMG'));
  protected readonly boatSpeedUnit = computed(() => this.symbol('boatSpeed'));
  protected readonly vmgToWaypointUnit = computed(() => this.symbol('vmgToWaypoint'));
  protected readonly driftUnit = computed(() => this.symbol('drift'));

  /** Theme gradient colours (fallbacks for non-m3 themes). */
  protected readonly gradianColor = computed<{ start: string; stop: string }>(() => {
    const t = this.theme() as unknown as Record<string, string> | undefined;
    return { start: t?.['blue'] ?? '#3298ff', stop: t?.['green'] ?? '#15af00' };
  }, { equal: (a, b) => a.start === b.start && a.stop === b.stop });

  private windSectorSub: Subscription | null = null;
  private historicalWindDirection: IWindDirSample[] = [];

  constructor() {
    this.bind('headingPath', () => true, v => {
      if (v != null) this.headingReceived = true;
      this.currentHeading.set(v ?? 0);
    }, this.normalizedConfig);
    this.bind('drift', cfg => !!cfg.driftEnable, v => this.driftFlow.set(v ?? 0));
    this.bind('set', cfg => !!cfg.driftEnable, v => this.driftSet.set(this.addHeading(-this.currentHeading(), v ?? 0)));
    this.bind('nextWaypointBearing', cfg => !!cfg.waypointEnable,
      v => this.waypointBearing.set(v == null ? null : Math.round(v < 0 ? 360 + v : v) % 360));
    // Apparent Wind Angle: feeds the wind sectors, its only use
    // Samples start once both the heading and the wind angle are known, so the first sector isn't
    // stretched between a heading of 0 and the real one.
    this.bind('appWindAngle', cfg => !!cfg.windSectorEnable, (v, cfg) => {
      if (v == null || !this.headingReceived) return;
      this.addHistoricalWindDirection(this.addHeading(this.currentHeading(), v), cfg.windSectorWindowSeconds ?? 5);
    });
    this.bind('tackTrue', () => true, v => this.tackTrue.set(v == null ? 0 : Math.round(v)));
    this.bind('polarSpeedRatio', () => true, v => this.polarSpeedRatio.set(v ?? 0));
    // Boat speed (top-right readout)
    this.bind('boatSpeed', () => true, v => this.boatSpeed.set(v ?? null));
    // Target Angle (switches automatically from beat to run angles depending on boat direction and wind angle)
    this.bind('targetAngle', () => true, v => this.targetAngle.set(v ?? 0));
    this.bind('optimalWindAngle', () => true, v => this.optimalWindAngle.set(v ?? 0));
    // Target VMG (switches automatically from beat to run angles depending on boat direction and wind angle)
    this.bind('targetVMG', () => true, v => this.targetVMG.set(v == null ? 0 : Math.round(v * 10) / 10));
    this.bind('VMG', () => true, v => this.VMG.set(v == null ? 0 : Math.round(v * 10) / 10));
    this.bind('vmgToWaypoint', () => true, v => this.vmgToWaypoint.set(v == null ? null : Math.round(v * 10) / 10));
    this.bind('trueWindSpeed', cfg => !!cfg.twsEnable, v => this.trueWindSpeed.set(v ?? null));
    // True Wind Angle (may be +/-180 or absolute 0-360 depending on path); always on: it drives
    // the true wind marker and the laylines (twsEnable only shows the TWS readout).
    this.bind('trueWindAngle', () => true, (v, _cfg, path) => {
      const value = v ?? 0;
      this.trueWindAngle.set(path.includes('angleTrueWater') || path.includes('angleTrueGround')
        ? this.addHeading(this.currentHeading(), value)
        : value < 0 ? 360 + value : value);
    });

    // Start / stop wind sectors interval
    effect(() => {
      const cfg = this.normalizedConfig();
      if (cfg.windSectorEnable) {
        if (!this.windSectorSub) {
          untracked(() => this.windSectorSub = interval(500).subscribe(() => this.historicalCleanup(cfg.windSectorWindowSeconds ?? 5)));
        }
      } else {
        this.windSectorSub?.unsubscribe();
        this.windSectorSub = null;
      }
    });
  }

  /**
   * Observes a path while its config has one and `enabled` holds, passing each value (null when the
   * path sends none) to `onValue`, with the config and path it was registered with.
   *
   * @param config Config signal read: the widget options (nothing until set), or the normalized config.
   */
  private bind(
    key: string,
    enabled: (cfg: IWidgetSvcConfig) => boolean,
    onValue: (value: number | null, cfg: IWidgetSvcConfig, path: string) => void,
    config: () => IWidgetSvcConfig | undefined = this.runtime.options
  ): void {
    effect(() => {
      const cfg = config();
      if (!cfg || !enabled(cfg)) return;
      const path = (cfg.paths as IPathArray | undefined)?.[key]?.path;
      if (!path) return;
      untracked(() => this.streams.observe(key, pkt => onValue((pkt?.data?.value as number | null) ?? null, cfg, path)));
    });
  }

  private symbol(key: string): string {
    return this.unitsService.getSymbol(this.paths()?.[key]?.convertUnitTo);
  }

  private addHistoricalWindDirection(windDirection: number, windowSeconds: number) {
    this.historicalWindDirection.push({ timestamp: Date.now(), windDirection });
    this.historicalCleanup(windowSeconds);
  }

  private arcForAngles(data: number[]): { min: number; max: number; mid: number } {
    if (!data || data.length === 0) return { min: 0, max: 0, mid: 0 };
    const result = data.slice(1).reduce(
      (acc, theValue) => {
        let value = theValue;
        while (value < acc.min - 180) value += 360;
        while (value > acc.max + 180) value -= 360;
        acc.min = Math.min(acc.min, value);
        acc.max = Math.max(acc.max, value);
        acc.mid = ((acc.max - acc.min) / 2) + acc.min;
        return acc;
      },
      { min: data[0], max: data[0], mid: data[0] }
    );
    return result;
  }

  /** Drops samples older than the window and updates the sector; no samples hides it. */
  private historicalCleanup(windowSeconds: number) {
    const n = Date.now() - (windowSeconds * 1000);
    this.historicalWindDirection = this.historicalWindDirection.filter(d => d.timestamp >= n);
    if (!this.historicalWindDirection.length) {
      this.trueWindMinHistoric.set(undefined);
      this.trueWindMidHistoric.set(undefined);
      this.trueWindMaxHistoric.set(undefined);
      return;
    }
    const arc = this.arcForAngles(this.historicalWindDirection.map(d => d.windDirection));
    this.trueWindMinHistoric.set(arc.min);
    this.trueWindMaxHistoric.set(arc.max);
    this.trueWindMidHistoric.set(arc.mid);
  }

  private addHeading(h1: number, h2: number) {
    return normalizeAngle(h1 + h2);
  }

  ngOnDestroy() {
    this.windSectorSub?.unsubscribe();
    this.windSectorSub = null;
  }

}
