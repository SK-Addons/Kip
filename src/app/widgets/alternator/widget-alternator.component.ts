import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, input } from '@angular/core';
import type { ITheme } from '../../core/theme/theme.service';
import { paletteColorVar, zoneColorVar } from '../../core/theme/theme-colors.util';
import { formatNumber } from '../../core/utils/number-format.util';
import { trackedDeviceIds } from '../../core/utils/tracked-devices.util';
import { widgetConfig } from '../../core/widget/widget-config';
import { firstLive, holdsFor, type Reading } from '../../core/widget/widget-reading';
import { chargeStageLabel, chargeStageStep } from '../../widget-kit/devices/charge-stage';
import { type Device, type DeviceMetrics, deviceReadings, powerFrom } from '../../widget-kit/devices/device-readings';
import { autoScale, clamp01, type ElectricalBand, ratingOf, zoneBands } from '../../widget-kit/devices/electrical-format';
import { highestSeen } from '../../widget-kit/devices/highest-seen';
import { ArcGaugeComponent } from '../../widget-kit/gauges/arc-gauge/arc-gauge.component';
import { WidgetLayoutComponent } from '../../widget-kit/layout/widget-layout/widget-layout.component';
import { WidgetValueComponent } from '../../widget-kit/layout/widget-value/widget-value.component';
import { StaleGroupDirective } from '../../widget-kit/stale/stale-group.directive';
import { StaleReadingDirective } from '../../widget-kit/stale/stale-reading.directive';
import { DEFAULT_CONFIG, PATHS } from './widget-alternator.config';

/** What the widget shows of each alternator. */
const METRICS = {
  name: { path: 'name', type: 'text', descriptive: true },
  bus: { path: 'associatedBus', type: 'text', descriptive: true },
  stage: { path: 'chargingMode', type: 'text' },
  voltage: { path: 'voltage', unit: 'V' },
  current: { path: 'current', unit: 'A' },
  power: { path: ['power', 'realPower'], unit: 'W' },
  temperature: { path: 'temperature', userUnit: 'Temperature' },
  field: { path: 'fieldDrive', unit: 'percentraw' },
  speed: { path: 'revolutions', unit: 'rpm' }
} satisfies DeviceMetrics;

type Alternator = Device<typeof METRICS>;

/** From this current up, an alternator charges; below, a sensor can read a little beside zero. */
const CHARGING_A = 1;

const FAULT = /fault|error|alarm/i;

/** A small labelled reading under the current. */
interface AlternatorDetail {
  label: string;
  reading: Reading<number>;
  decimals: number;
  /** In kW from 1000 W up. */
  power: boolean;
}

/** An alternator as the rows and dials show it. */
interface AlternatorView extends Pick<Alternator, 'id' | 'current' | 'temperature'> {
  name: string;
  /** It does not turn, or its regulator says it is off. */
  off: boolean;
  /** How much of its rating, or of the highest current seen, it gives. */
  pct: number;
  color: string;
  bands: ElectricalBand[];
  /** `/ 120`; empty without a rating. */
  limitText: string;
  /** What it sends besides its current and temperature. */
  details: AlternatorDetail[];
  stateText: string;
  stateColor: string;
  /** What the state comes from, for the stale mask. */
  state: Reading<unknown>;
}

/**
 * Alternators: the current each gives against its rating, and its temperature, which limits it; then its output
 * voltage and power, field drive and speed. Rows, or a dial each. What an alternator never sends does not show.
 */
@Component({
  selector: 'widget-alternator',
  templateUrl: './widget-alternator.component.html',
  styleUrl: './widget-alternator.component.scss',
  imports: [ArcGaugeComponent, NgTemplateOutlet, StaleGroupDirective, StaleReadingDirective, WidgetLayoutComponent, WidgetValueComponent]
})
export class WidgetAlternatorComponent {
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  private readonly config = widgetConfig(DEFAULT_CONFIG);
  private readonly alternators = deviceReadings(PATHS, METRICS, () => trackedDeviceIds(this.config().alternator?.trackedDevices));
  private readonly highestCurrent = highestSeen(() => this.alternators().map(({ id, current }) => [id, current] as const));

  protected readonly layout = computed(() => this.config().alternatorLayout === 'dial' ? 'dial' : 'simple');
  protected readonly colorRole = computed(() => this.config().color ?? 'contrast');
  /** Colour of the current and its bar. */
  protected readonly color = computed(() => paletteColorVar(this.colorRole()));
  protected readonly views = computed(() => this.alternators().filter(hasReadings).map(alternator => this.alternatorView(alternator)));

  private alternatorView(alternator: Alternator): AlternatorView {
    const { id, current } = alternator;
    const rating = ratingOf(current, this.config().alternatorRatedCurrentA);
    const max = rating ?? autoScale(this.highestCurrent(id), 5);
    const offCause = offReading(alternator);
    const stage = chargeStageLabel(alternator.stage.value);
    // A fault shows even while the alternator is stopped.
    const showsOff = offCause !== null && !FAULT.test(stage);
    return {
      ...alternator,
      name: current.displayName || alternator.name.value || `Alternator ${id}`,
      off: offCause !== null,
      pct: clamp01((current.value ?? 0) / max) * 100,
      color: zoneColorVar(current.state) ?? 'var(--value-color)',
      bands: zoneBands(current, max),
      limitText: rating === null ? '' : `/ ${formatNumber(rating, 0)}`,
      details: detailsOf(alternator),
      stateText: showsOff ? 'Off' : stage,
      stateColor: showsOff ? 'var(--kip-contrast-dim-color)' : stageColor(stage),
      state: showsOff ? offCause : alternator.stage
    };
  }
}

/** An alternator shows once it has sent something to draw, even with no value now. */
function hasReadings({ voltage, current, power, temperature, field, speed }: Alternator): boolean {
  return [voltage, current, power, temperature, field, speed].some(reading => reading.received);
}

/**
 * The reading that says an alternator is off: its regulator, else a speed of zero, unless it gives a current (some
 * regulators have no speed sensor and send zero). Not its voltage, which can be the one of the battery, nor a current
 * of zero: a regulator can stop the charge while the engine runs.
 */
function offReading({ stage, speed, current, power }: Alternator): Reading<unknown> | null {
  const charges = !current.staleness.stale && (current.value ?? 0) >= CHARGING_A;
  const says = [/^off\b/i.test(stage.value ?? '') ? stage : null, speed.value === 0 && !charges ? speed : null];
  return says.find(reading => reading && holdsFor(reading, [current, power])) ?? null;
}

/** The voltage is the one of the alternator's own output: under the name of its bus when it sends one, never as a battery's. */
function detailsOf({ bus, voltage, current, power, field, speed }: Alternator): AlternatorDetail[] {
  const hasPower = power.received || (voltage.received && current.received);
  return [
    { label: bus.value ?? 'DC out', reading: voltage, decimals: 1, power: false, shown: voltage.received },
    { label: 'Power', reading: firstLive(power, powerFrom(voltage, current)), decimals: 0, power: true, shown: hasPower },
    { label: 'Field', reading: field, decimals: 0, power: false, shown: field.received },
    { label: 'Speed', reading: speed, decimals: 0, power: false, shown: speed.received }
  ].filter(({ shown }) => shown);
}

/** A charging stage in the widget's colour, a fault in the alarm colour, the rest muted. */
function stageColor(stage: string): string {
  if (FAULT.test(stage)) return 'var(--kip-zone-alarm-color)';
  return chargeStageStep(stage) >= 0 ? 'var(--value-color)' : 'var(--kip-contrast-dim-color)';
}
