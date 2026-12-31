import { Component, NgZone, OnDestroy, OnInit, inject, input, signal } from '@angular/core';
import { MatDividerModule } from '@angular/material/divider';
import { TitleCasePipe } from '@angular/common';
import type { AisAton, AisBasestation, AisSar, AisTrack, AisVessel } from '../../../core/data/ais-processing.service';
import { formatNumber } from '../../../widget-kit/text/number-format.util';
import { UnitsService } from '../../../core/data/units.service';

@Component({
  selector: 'dialog-ais-target',
  imports: [MatDividerModule, TitleCasePipe],
  templateUrl: './dialog-ais-target.component.html',
  styleUrls: ['./dialog-ais-target.component.scss'],
})
export class DialogAisTargetComponent implements OnInit, OnDestroy {
  private static readonly CLOCK_INTERVAL_MS = 1000;
  /** The target, as it was when the dialog opened. */
  public readonly track = input.required<AisTrack>();
  private readonly units = inject(UnitsService);
  private readonly ngZone = inject(NgZone);
  private readonly now = signal(Date.now());
  private nowTimer: number | null = null;

  ngOnInit(): void {
    this.startClock();
  }

  protected formatDirection(value: number | null | undefined): string {
    return this.format(value, 'deg', 0);
  }

  protected formatSpeed(value: number | null | undefined): string {
    return this.format(value, 'knots', 1);
  }

  protected formatNauticalMilesWithUnit(value: number | null | undefined): string {
    return this.format(value, 'nm', 1, ' nm');
  }

  protected formatAngleWithUnit(value: number | null | undefined): string {
    if (value === null || value === undefined || !Number.isFinite(value)) return '--';
    return `${formatNumber(value, 0)}°`;
  }

  /** A length or a beam, with the decimals it has; `?m` when it is not known. */
  protected formatMeters(value: number | null | undefined): string {
    return value ? `${formatNumber(value, 2, { trim: true })}m` : '?m';
  }

  /** A Signal K value in a unit, as the browser's language writes it; `--` without one. */
  private format(value: number | null | undefined, unit: string, decimals: number, suffix = ''): string {
    const converted = value === null || value === undefined ? null : this.units.convertToUnit(unit, value);
    return converted === null || !Number.isFinite(converted) ? '--' : `${formatNumber(converted, decimals)}${suffix}`;
  }

  protected formatRemainingTime(value: number | null | undefined): string {
    if (value === null || value === undefined || !Number.isFinite(value)) return '--';
    const total = Math.max(0, Math.round(value));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const seconds = total % 60;
    return hours > 0
      ? `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
      : `${minutes}:${String(seconds).padStart(2, '0')}`;
  }

  protected formatSinceTimestamp(timestampMs: number | null | undefined): string {
    if (timestampMs === null || timestampMs === undefined || !Number.isFinite(timestampMs)) return '--';
    const deltaSec = Math.max(0, Math.floor((this.now() - timestampMs) / 1000));
    const hours = Math.floor(deltaSec / 3600);
    const minutes = Math.floor((deltaSec % 3600) / 60);
    const seconds = deltaSec % 60;
    return hours > 0
      ? `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
      : `${minutes}:${String(seconds).padStart(2, '0')}`;
  }

  protected formatRateOfTurn(value: number | null | undefined): string {
    if (value === null || value === undefined || !Number.isFinite(value)) return '--';
    const direction = value >= 0 ? 'Stb' : 'Port';
    return `${direction} ${this.format(Math.abs(value), 'deg/min', 0, '°/min')}`;
  }

  protected formatLatLon(value: number | null | undefined, d : "latitudeMin" | "longitudeMin"): string {
    if (value === null || value === undefined || !Number.isFinite(value)) return '--';
    return this.units.convertToUnit(d, value)?.toString() ?? '--';
  }

  protected formatText(value: string | null | undefined): string {
    return value && value.length ? value : '--';
  }

  protected hasClosestApproach(value: AisVessel['closestApproach'] | null | undefined): boolean {
    if (!value) return false;
    return typeof value.bearing === 'number'
      || typeof value.range === 'number'
      || typeof value.distance === 'number'
      || typeof value.timeTo === 'number';
  }

  protected isVesselLike(target: AisTrack): target is AisVessel | AisSar {
    return target.type === 'vessel' || target.type === 'sar';
  }

  protected isAton(target: AisTrack): target is AisAton {
    return target.type === 'aton';
  }

  protected isBasestation(target: AisTrack): target is AisBasestation {
    return target.type === 'basestation';
  }

  private startClock(): void {
    this.ngZone.runOutsideAngular(() => {
      this.nowTimer = window.setInterval(() => {
        this.ngZone.run(() => {
          this.now.set(Date.now());
        });
      }, DialogAisTargetComponent.CLOCK_INTERVAL_MS);
    });
  }

  ngOnDestroy(): void {
    if (this.nowTimer !== null) {
      clearInterval(this.nowTimer);
      this.nowTimer = null;
    }
  }
}
