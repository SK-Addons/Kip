import { Component, effect, signal, computed, inject, input, untracked, OnDestroy } from '@angular/core';
import { SvgRacesteerComponent } from './svg-racesteer/svg-racesteer.component';
import { widgetConfig } from '../../widget-kit/runtime/widget-runtime.directive';
import { WidgetDataDirective } from '../../widget-kit/runtime/widget-data.directive';
import { liveValue } from '../../widget-kit/runtime/widget-reading';
import { ITheme } from '../../core/theme/theme.service';
import { interval, Subscription } from 'rxjs';
import { normalizeAngle } from '../../core/utils/angle.util';
import { DEFAULT_CONFIG, PATHS } from './widget-racesteer.config';

interface IWindDirSample { timestamp: number; windDirection: number; }

/** Marker angles are drawn to the degree: rounded first, a smaller change does not start their animation again. */
function roundOrNull(angle: number | null): number | null {
  return angle === null ? null : Math.round(angle);
}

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

  private readonly data = inject(WidgetDataDirective);

  // The heading, the corners: a stale one keeps its last value, under the mask.
  protected readonly heading = this.data.reading<number>('headingPath');
  protected readonly trueWindSpeed = this.data.reading<number>('trueWindSpeed', () => this.twsEnabledValue());
  protected readonly boatSpeed = this.data.reading<number>('boatSpeed', () => this.speedEnabledValue());
  protected readonly tackTrue = this.data.reading<number>('tackTrue', () => this.tackEnabledValue());
  protected readonly vmgToWaypoint = this.data.reading<number>('vmgToWaypoint', () => this.waypointEnabledValue() && this.waypointVmgEnabledValue());
  protected readonly waypointBearing = this.data.reading<number>('nextWaypointBearing', () => this.waypointEnabledValue());

  // What is on the dial shows live data only: an old marker among live ones gives a wrong direction to steer by.
  private readonly trueWind = this.data.reading<number>('trueWindAngle');
  private readonly set = this.data.reading<number>('set', () => this.driftEnabledValue());
  private readonly target = this.data.reading<number>('targetAngle');
  private readonly optimal = this.data.reading<number>('optimalWindAngle');
  private readonly polarRatio = this.data.reading<number>('polarSpeedRatio');
  private readonly made = this.data.reading<number>('VMG');
  protected readonly targetMade = this.data.reading<number>('targetVMG');
  protected readonly drift = this.data.reading<number>('drift', () => this.driftEnabledValue());
  private readonly liveHeading = computed(() => liveValue(this.heading()));
  protected readonly driftFlow = computed(() => liveValue(this.drift()));
  protected readonly driftSet = computed(() => roundOrNull(liveValue(this.set())));
  protected readonly targetAngle = computed(() => roundOrNull(liveValue(this.target())));
  protected readonly optimalWindAngle = computed(() => liveValue(this.optimal()));
  protected readonly polarSpeedRatio = computed(() => liveValue(this.polarRatio()));
  protected readonly VMG = computed(() => liveValue(this.made()));
  protected readonly targetVMG = computed(() => liveValue(this.targetMade()));
  /** Wind sector bounds over the window; undefined (sectors hidden) until wind samples arrive. */
  protected readonly trueWindMinHistoric = signal<number | undefined>(undefined);
  protected readonly trueWindMidHistoric = signal<number | undefined>(undefined);
  protected readonly trueWindMaxHistoric = signal<number | undefined>(undefined);
  protected readonly normalizedConfig = widgetConfig(DEFAULT_CONFIG, PATHS);
  protected readonly driftEnabledValue = computed<boolean>(() => this.normalizedConfig().driftEnable ?? false);
  protected readonly waypointEnabledValue = computed<boolean>(() => this.normalizedConfig().waypointEnable ?? false);
  protected readonly twsEnabledValue = computed<boolean>(() => this.normalizedConfig().twsEnable ?? true);
  protected readonly speedEnabledValue = computed<boolean>(() => this.normalizedConfig().speedEnable ?? true);
  protected readonly tackEnabledValue = computed<boolean>(() => this.normalizedConfig().tackEnable ?? true);
  protected readonly waypointVmgEnabledValue = computed<boolean>(() => this.normalizedConfig().waypointVmgEnable ?? true);
  protected readonly laylineEnabledValue = computed<boolean>(() => this.normalizedConfig().laylineEnable ?? true);
  protected readonly windSectorEnabledValue = computed<boolean>(() => this.normalizedConfig().windSectorEnable ?? true);

  private readonly sectorWindowSeconds = computed(() => this.normalizedConfig().windSectorWindowSeconds ?? 5);

  private readonly paths = computed(() => this.normalizedConfig().paths);
  /**
   * True wind as an angle to the bow, where its marker is drawn; null without live data. `angleTrueWater` and
   * `angleTrueGround` already are one. Other paths are compass directions: it is what is left after the heading.
   */
  protected readonly trueWindBowAngle = computed(() => {
    const path = this.paths()?.['trueWindAngle']?.path ?? '';
    const value = liveValue(this.trueWind());
    if (value === null) return null;
    if (path.includes('angleTrueWater') || path.includes('angleTrueGround')) return Math.round(value);
    const heading = this.liveHeading();
    return heading === null ? null : Math.round(normalizeAngle(value - heading));
  });
  /** Theme gradient colours (fallbacks for non-m3 themes). */
  protected readonly gradianColor = computed<{ start: string; stop: string }>(() => {
    const t = this.theme() as unknown as Record<string, string> | undefined;
    return { start: t?.['blue'] ?? '#3298ff', stop: t?.['green'] ?? '#15af00' };
  }, { equal: (a, b) => a.start === b.start && a.stop === b.stop });

  private windSectorSub: Subscription | null = null;
  private historicalWindDirection: IWindDirSample[] = [];

  constructor() {
    // Apparent wind angle: feeds the wind sectors, its only use. The sectors are on the compass card: a sample is
    // the wind angle plus the heading, and needs both. Observed: each update is a sample, the same angle included.
    effect(() => {
      const cfg = this.normalizedConfig();
      if (!cfg.paths?.appWindAngle?.path) return;
      untracked(() => this.data.observe('appWindAngle', update => {
        if (!cfg.windSectorEnable) return false;
        const angle = update.data.value as number | null;
        const heading = this.liveHeading();
        if (angle == null) this.clearWindHistory();
        else if (heading !== null) this.addHistoricalWindDirection(normalizeAngle(heading + angle));
        return true;
      }));
    });
    effect(() => {
      if (this.liveHeading() === null) untracked(() => this.clearWindHistory());
    });

    // Start / stop wind sectors interval
    effect(() => {
      const cfg = this.normalizedConfig();
      if (cfg.windSectorEnable) {
        if (!this.windSectorSub) {
          untracked(() => this.windSectorSub = interval(500).subscribe(() => this.historicalCleanup()));
        }
      } else {
        this.windSectorSub?.unsubscribe();
        this.windSectorSub = null;
      }
    });
  }

  private addHistoricalWindDirection(windDirection: number) {
    this.historicalWindDirection.push({ timestamp: Date.now(), windDirection });
    this.historicalCleanup();
  }

  private clearWindHistory() {
    this.historicalWindDirection = [];
    this.historicalCleanup();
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
  private historicalCleanup() {
    const n = Date.now() - (this.sectorWindowSeconds() * 1000);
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

  ngOnDestroy() {
    this.windSectorSub?.unsubscribe();
    this.windSectorSub = null;
  }

}
