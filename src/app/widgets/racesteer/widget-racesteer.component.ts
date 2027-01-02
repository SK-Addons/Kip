import { Component, effect, signal, computed, inject, input, untracked, OnDestroy, type Signal } from '@angular/core';
import { type RacesteerCorner, SvgRacesteerComponent } from './svg-racesteer/svg-racesteer.component';
import { widgetConfig } from '../../widget-kit/runtime/widget-runtime.directive';
import { WidgetDataDirective } from '../../widget-kit/runtime/widget-data.directive';
import { combine, liveValue, sameReading, type Reading } from '../../widget-kit/runtime/widget-reading';
import type { CornerDetail } from '../../widget-kit/gauges/corner-readout/corner-readout.component';
import { CORNER_PLACES } from '../../widget-kit/gauges/corner-readout';
import { ITheme } from '../../core/theme/theme.service';
import { interval, Subscription } from 'rxjs';
import { angleTurn, isCompassDirection, normalizeAngle, trueWindToBow } from '../../core/utils/angle.util';
import { turnToOtherTack, wholeBearing } from './race-angles';
import { type CornerPath, type CornerReadout, DEFAULT_CONFIG, PATHS } from './widget-racesteer.config';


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
  protected readonly waypointBearing = this.data.reading<number>('nextWaypointBearing', () => this.waypointEnabledValue() || this.isInCorner('vmgToWaypoint'));
  private readonly cornerReadings: Record<CornerPath, Signal<Reading<number>>> = {
    trueWindSpeed: this.cornerReading('trueWindSpeed'),
    appWindSpeed: this.cornerReading('appWindSpeed'),
    boatSpeed: this.cornerReading('boatSpeed'),
    vmgToWaypoint: this.cornerReading('vmgToWaypoint'),
    depthPath: this.cornerReading('depthPath')
  };

  // What is on the dial shows live data only: an old marker among live ones gives a wrong direction to steer by.
  private readonly trueWind = this.data.reading<number>('trueWindAngle');
  private readonly set = this.data.reading<number>('set', () => this.driftEnabledValue());
  private readonly target = this.data.reading<number>('targetAngle');
  private readonly angleError = this.data.reading<number>('targetAngleError');
  private readonly polarRatio = this.data.reading<number>('polarSpeedRatio');
  private readonly made = this.data.reading<number>('VMG');
  protected readonly targetMade = this.data.reading<number>('targetVMG');
  protected readonly drift = this.data.reading<number>('drift', () => this.driftEnabledValue());
  private readonly liveHeading = computed(() => liveValue(this.heading()));
  protected readonly driftFlow = computed(() => liveValue(this.drift()));
  protected readonly driftSet = computed(() => roundOrNull(liveValue(this.set())));
  protected readonly targetAngle = computed(() => roundOrNull(liveValue(this.target())));
  protected readonly targetAngleError = computed(() => liveValue(this.angleError()));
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
  protected readonly laylineEnabledValue = computed<boolean>(() => this.normalizedConfig().laylineEnable ?? true);
  protected readonly windSectorEnabledValue = computed<boolean>(() => this.normalizedConfig().windSectorEnable ?? true);

  private readonly sectorWindowSeconds = computed(() => this.normalizedConfig().windSectorWindowSeconds ?? 5);

  private readonly paths = computed(() => this.normalizedConfig().paths);
  private readonly windPath = computed(() => this.paths()?.['trueWindAngle']?.path ?? '');
  /** True wind as an angle to the bow, -180 to 180. A compass direction needs the heading too. */
  private readonly windToBow = computed<Reading<number>>(() => {
    const path = this.windPath();
    return isCompassDirection(path)
      ? combine([this.trueWind(), this.heading()], (wind: number, heading: number) => angleTurn(0, trueWindToBow(path, wind, heading)))
      : combine([this.trueWind()], (wind: number) => angleTurn(0, wind));
  });
  /** Where its marker is drawn; null without live data. */
  protected readonly trueWindBowAngle = computed(() => roundOrNull(liveValue(this.windToBow())));

  /** The turn to the target angle of the other tack or gybe, and the heading after it: not the plugin's `tackTrue`, which leaves out the wind angle. */
  private readonly tackTurn = computed(() => combine([this.windToBow(), this.target()], turnToOtherTack, '°'));
  private readonly tackHeading = computed(() =>
    combine([this.heading(), this.tackTurn()], (heading: number, turn: number) => wholeBearing(heading + turn), '°'), { equal: sameReading });
  // The small lines of the corners: on their own, so that another value does not draw them again.
  private readonly turnReading = computed(() => combine([this.tackTurn()], (turn: number) => Math.round(Math.abs(turn)), '°'), { equal: sameReading });
  private readonly turnDetail = computed<CornerDetail>(() => ({ label: 'TURN', reading: this.turnReading() }));
  private readonly bearingReading = computed(() => combine([this.waypointBearing()], wholeBearing, '°T'), { equal: sameReading });
  private readonly bearingDetail = computed<CornerDetail>(() => ({ label: 'BRG', reading: this.bearingReading() }));

  protected readonly cornerSize = computed(() => this.normalizedConfig().cornerSize);
  /** What the corners show: a corner without data yet shows `--`. */
  protected readonly corners = computed<RacesteerCorner[]>(() => CORNER_PLACES.flatMap(place => {
    const { readout } = this.normalizedConfig().corners[place];
    return readout === 'none' ? [] : [{ place, ...this.cornerContent(readout) }];
  }));

  /** Theme gradient colours (fallbacks for non-m3 themes). */
  protected readonly gradianColor = computed<{ start: string; stop: string }>(() => {
    const t = this.theme() as unknown as Record<string, string> | undefined;
    return { start: t?.['blue'] ?? '#3298ff', stop: t?.['green'] ?? '#15af00' };
  }, { equal: (a, b) => a.start === b.start && a.stop === b.stop });

  private windSectorSub: Subscription | null = null;
  private historicalWindDirection: IWindDirSample[] = [];

  constructor() {
    // The history of the true wind: feeds the wind sectors. They are on the compass card: a sample is a compass
    // direction. Observed: each update is a sample, the same angle included.
    effect(() => {
      const cfg = this.normalizedConfig();
      if (!cfg.paths?.trueWindAngle?.path) return;
      untracked(() => this.data.observe('trueWindAngle', update => {
        if (!cfg.windSectorEnable) return false;
        const angle = update.data.value as number | null;
        const heading = this.liveHeading();
        if (angle == null) this.clearWindHistory();
        else if (heading !== null) this.addHistoricalWindDirection(normalizeAngle(isCompassDirection(this.windPath()) ? angle : heading + angle));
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

  private isInCorner(readout: CornerReadout): boolean {
    return Object.values(this.normalizedConfig().corners).some(corner => corner.readout === readout);
  }

  /** The reading of a path that the corners show: it counts for the widget while one does. */
  private cornerReading(key: CornerPath): Signal<Reading<number>> {
    return this.data.reading<number>(key, () => this.isInCorner(key));
  }

  /** What a corner shows of a readout. The label has the colour of the marker of the same data on the dial. */
  private cornerContent(readout: Exclude<CornerReadout, 'none'>): Omit<RacesteerCorner, 'place'> {
    if (readout === 'tack') {
      return {
        label: 'Tack / Gybe', color: 'yellow', reading: this.tackHeading(), decimals: 0, reference: 'T',
        detail: this.turnDetail()
      };
    }
    const reading = this.cornerReadings[readout]();
    switch (readout) {
      case 'trueWindSpeed': return { label: 'TWS', color: 'contrast', reading };
      case 'appWindSpeed': return { label: 'AWS', color: 'contrast', reading };
      case 'boatSpeed': return { label: 'Speed', color: 'contrast', reading, isPerformance: true };
      case 'depthPath': return { label: 'DPT', color: 'blue', reading };
      case 'vmgToWaypoint': return { label: 'WPT VMG', color: 'orange', reading, detail: this.bearingDetail() };
    }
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
