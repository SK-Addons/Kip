import { Component, OnDestroy, inject, input, effect, untracked, signal, computed, type Signal } from '@angular/core';
import { Subscription, interval } from 'rxjs';
import { SvgWindsteerComponent, type WindsteerCorner } from './svg-windsteer/svg-windsteer.component';
import { widgetConfig } from '../../widget-kit/runtime/widget-runtime.directive';
import { WidgetDataDirective } from '../../widget-kit/runtime/widget-data.directive';
import type { CornerPlace } from '../../widget-kit/gauges/corner-readout/corner-readout.component';
import { liveValue, type Reading } from '../../widget-kit/runtime/widget-reading';
import { ITheme } from '../../core/theme/theme.service';
import { angleTurn, normalizeAngle } from '../../core/utils/angle.util';
import { type CornerPath, DEFAULT_CONFIG } from './widget-windsteer.config';

const CORNERS: readonly CornerPlace[] = ['topLeft', 'topRight', 'bottomLeft', 'bottomRight'];

@Component({
  selector: 'widget-wind-steer',
  templateUrl: './widget-windsteer.component.html',
  imports: [SvgWindsteerComponent]
})
export class WidgetWindComponent implements OnDestroy {
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  private readonly data = inject(WidgetDataDirective);
  protected readonly cfg = widgetConfig(DEFAULT_CONFIG);
  protected readonly compassModeEnabledValue = computed(() => this.cfg().compassModeEnabled ?? false);
  protected readonly courseOverGroundEnabledValue = computed(() => this.cfg().courseOverGroundEnable ?? false);
  protected readonly twaEnabledValue = computed(() => this.cfg().twaEnable ?? false);
  protected readonly laylineAngleValue = computed(() => this.cfg().laylineAngle ?? 40);
  protected readonly closeHauledLineEnabledValue = computed(() => this.cfg().laylineEnable ?? false);
  protected readonly windSectorEnabledValue = computed(() => this.cfg().windSectorEnable ?? false);
  protected readonly driftEnabledValue = computed(() => this.cfg().driftEnable ?? false);
  protected readonly waypointEnabledValue = computed(() => this.cfg().waypointEnable ?? false);

  private readonly heading = this.data.reading<number>('headingPath');
  private readonly appWind = this.data.reading<number>('appWindAngle');
  private readonly trueWind = this.data.reading<number>('trueWindAngle', () => this.twaEnabledValue());
  private readonly course = this.data.reading<number>('courseOverGround', () => this.compassModeEnabledValue() && this.courseOverGroundEnabledValue());
  private readonly waypoint = this.data.reading<number>('nextWaypointBearing', () => this.compassModeEnabledValue() && this.waypointEnabledValue());
  private readonly set = this.data.reading<number>('set', () => this.compassModeEnabledValue() && this.driftEnabledValue());
  protected readonly drift = this.data.reading<number>('drift', () => this.compassModeEnabledValue() && this.driftEnabledValue());
  /** What the corners can show, each in the colour of what shows the same data, or the same water, on the dial. */
  private readonly readouts: Record<CornerPath, { label: () => string; color: string; reading: Signal<Reading<number>> }> = {
    appWindSpeed: { label: () => 'AWS', color: 'orange', reading: this.cornerReading('appWindSpeed') },
    trueWindSpeed: { label: () => 'TWS', color: 'yellow', reading: this.cornerReading('trueWindSpeed') },
    speedPath: { label: () => this.speedLabel(), color: 'contrast', reading: this.cornerReading('speedPath') },
    speedOverGround: { label: () => 'SOG', color: 'pink', reading: this.cornerReading('speedOverGround') },
    vmg: { label: () => 'VMG', color: 'contrast', reading: this.cornerReading('vmg') },
    depthPath: { label: () => 'DPT', color: 'blue', reading: this.cornerReading('depthPath') }
  };
  protected readonly cornerSize = computed(() => this.cfg().cornerSize);
  /** The corners that show something, once its path sent a value. */
  protected readonly corners = computed<WindsteerCorner[]>(() => CORNERS.flatMap(place => {
    const { readout, ignoreZones } = this.cfg().corners[place];
    if (readout === 'none') return [];
    const { label, color, reading } = this.readouts[readout];
    return reading().value === null ? [] : [{ place, label: label(), color, reading: reading(), ignoreZones }];
  }));

  // What is on the dial shows live data only: an old marker among live ones gives a wrong direction to steer by.
  protected readonly currentHeading = computed(() => wholeDegrees(liveValue(this.heading())));
  protected readonly appWindAngle = computed(() => wholeDegrees(liveValue(this.appWind())));
  protected readonly courseOverGroundAngle = computed(() => wholeDegrees(liveValue(this.course())));
  protected readonly waypointAngle = computed(() => wholeDegrees(liveValue(this.waypoint())));
  protected readonly driftSet = computed(() => wholeDegrees(liveValue(this.set())));
  protected readonly driftFlow = computed(() => liveValue(this.drift()));
  /** True wind as an angle to the bow; a compass direction needs the heading too. */
  protected readonly trueWindBowAngle = computed(() => {
    const path = this.paths()?.['trueWindAngle']?.path ?? '';
    const value = liveValue(this.trueWind());
    const heading = liveValue(this.heading());
    if (value === null || (heading === null && isCompassDirection(path))) return null;
    return wholeDegrees(trueWindToBow(path, value, heading ?? 0));
  });

  private readonly paths = computed(() => this.cfg().paths);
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

  constructor() {
    effect(() => {
      this.cfg();
      untracked(() => {
        this.stopWindSectors();
        this.startWindSectors();
      });
    });
    // The wind history: each change of the apparent wind, and nothing left once its data stops.
    effect(() => {
      const angle = this.appWindAngle();
      untracked(() => {
        if (angle === null) this.clearWindHistory();
        else this.addHistoricalWindDirection(angle);
      });
    });
  }

  /** The reading of a path that the corners show: it counts for the widget while one does. */
  private cornerReading(key: CornerPath): Signal<Reading<number>> {
    return this.data.reading<number>(key, () => Object.values(this.cfg().corners).some(({ readout }) => readout === key));
  }

  ngOnDestroy() {
    this.stopWindSectors();
  }

  private startWindSectors() {
    this.clearWindHistory();
    if (!this.cfg().windSectorEnable) return;

    const angle = this.appWindAngle();
    if (angle !== null) this.addHistoricalWindDirection(angle);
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

/** An angle to the degree, 0-359: the dial moves only when the degree changes. */
function wholeDegrees(angle: number | null): number | null {
  return angle === null ? null : normalizeAngle(Math.round(angle));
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
