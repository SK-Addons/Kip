import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, input } from '@angular/core';
import type { ITheme } from '../../core/theme/theme.service';
import { paletteColorVar, zoneColorVar } from '../../core/theme/theme-colors.util';
import { normalizeMemberIds, trackedDeviceIds } from '../../core/utils/tracked-devices.util';
import { mostSevereState } from '../../core/utils/zone-state.util';
import { widgetConfig } from '../../core/widget/widget-config';
import { combine, firstLive, NO_READING, type Reading } from '../../core/widget/widget-reading';
import { type Device, type DeviceMetrics, deviceReadings, powerFrom } from '../../widget-kit/devices/device-readings';
import { clamp01 } from '../../widget-kit/devices/electrical-format';
import { type WidgetDetail, WidgetDetailsComponent } from '../../widget-kit/layout/widget-details/widget-details.component';
import { WidgetLayoutComponent } from '../../widget-kit/layout/widget-layout/widget-layout.component';
import { WidgetValueComponent } from '../../widget-kit/layout/widget-value/widget-value.component';
import { StaleGroupDirective } from '../../widget-kit/stale/stale-group.directive';
import { StaleReadingDirective } from '../../widget-kit/stale/stale-reading.directive';
import { type BmsBankConfig, type BmsConfig, DEFAULT_CONFIG, PATHS } from './widget-bms.config';

/** What the widget shows of each battery. */
const METRICS = {
  name: { path: 'name', type: 'text', descriptive: true },
  soc: { path: 'capacity.stateOfCharge', unit: 'percent' },
  voltage: { path: 'voltage', unit: 'V' },
  current: { path: 'current', unit: 'A' },
  temperature: { path: 'temperature', userUnit: 'Temperature' },
  /** In seconds. */
  time: { path: 'capacity.timeRemaining' },
  // Signal K sends capacities as a charge, in coulombs.
  remaining: { path: 'capacity.remaining', unit: 'Ah' },
  actual: { path: 'capacity.actual', unit: 'Ah', descriptive: true },
  nominal: { path: 'capacity.nominal', unit: 'Ah', descriptive: true }
} satisfies DeviceMetrics;

type Battery = Device<typeof METRICS>;

/** What a row or a ring shows, of a battery or of a bank. */
type BatteryReadings = Pick<Battery, 'soc' | 'voltage' | 'current' | 'temperature' | 'time' | 'remaining'> & { power: Reading<number> };

/** A battery or a bank as the rows and rings show it. */
interface BatteryView extends BatteryReadings {
  id: string;
  name: string;
  isBank: boolean;
  /** The charge in whole percent, `--` for none, for screen readers. */
  socText: string;
  socColor: string;
  /** Lit segments of the 10-segment charge bar, 0-10. */
  litSegments: number;
  ringDash: string;
  /** Charging, Discharging or Idle, from the current; empty without one. */
  stateText: string;
  stateColor: string;
  timeText: string;
  details: WidgetDetail[];
}

@Component({
  selector: 'widget-bms',
  templateUrl: './widget-bms.component.html',
  styleUrl: './widget-bms.component.scss',
  imports: [NgTemplateOutlet, StaleGroupDirective, StaleReadingDirective, WidgetDetailsComponent, WidgetLayoutComponent, WidgetValueComponent]
})
export class WidgetBmsComponent {
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  private readonly config = widgetConfig(DEFAULT_CONFIG);
  private readonly tracked = computed(() => trackedDeviceIds(this.config().bms?.trackedDevices));
  private readonly banks = computed(() => banksOf(this.config().bms));
  /** The batteries of the selection, and those of the banks. */
  protected readonly batteries = deviceReadings(PATHS, METRICS, () => {
    const tracked = this.tracked();
    return tracked.length ? [...new Set([...tracked, ...this.banks().flatMap(bank => bank.batteryIds)])] : [];
  });

  protected readonly layout = computed(() => this.config().bmsLayout === 'rings' ? 'rings' : 'rows');
  protected readonly colorRole = computed(() => this.config().color ?? 'contrast');
  /** Colour of the readings and of the charge. */
  protected readonly color = computed(() => paletteColorVar(this.colorRole()));
  /** One per bank, then one per battery of the selection that is not in a bank. */
  protected readonly views = computed(() => {
    const batteries = this.batteries();
    const banks = this.banks();
    const tracked = this.tracked();
    const banked = new Set(banks.flatMap(bank => bank.batteryIds));
    return [
      ...banks.map(bank => batteryView(`bank:${bank.id}`, bank.name, true, bankReadings(bank, batteries))),
      ...batteries.filter(({ id }) => !banked.has(id) && (!tracked.length || tracked.includes(id)))
        .map(battery => batteryView(battery.id, battery.name.value || `Battery ${battery.id}`, false, batteryReadings(battery)))
    ];
  });
  /** One battery or bank: the widget title names it, so its ring or row does not repeat the name. */
  protected readonly single = computed(() => this.views().length === 1);
  protected readonly title = computed(() => {
    const banks = this.banks();
    if (banks.length === 1) return banks[0].name;
    const views = this.views();
    return views.length === 1 ? views[0].name : 'Batteries';
  });
  /** Steps of the charge bar: a segment is lit while its step is below the view's `litSegments`. */
  protected readonly segmentSteps = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
}

/** The banks of the config: its groups, else the banks saved before there were groups. */
function banksOf(config: Partial<BmsConfig['bms']> | undefined): BmsBankConfig[] {
  const bankOf = (bank: { id?: string; name?: string; connectionMode?: string }, index: number, members: unknown): BmsBankConfig => {
    const id = bank?.id?.trim() || `bank-${index}`;
    return {
      id,
      name: bank?.name?.trim() || id,
      batteryIds: normalizeMemberIds(members).sort((a, b) => a.localeCompare(b)),
      connectionMode: bank?.connectionMode === 'series' ? 'series' : 'parallel'
    };
  };
  const groups = config?.groups ?? [];
  return groups.length ? groups.map((group, index) => bankOf(group, index, group?.memberIds))
    : (config?.banks ?? []).map((bank, index) => bankOf(bank, index, bank?.batteryIds));
}

function batteryReadings(battery: Battery): BatteryReadings {
  // Without its full capacity, the remaining charge says little.
  return { ...battery, power: powerOf(battery), remaining: battery.actual.value ? battery.remaining : NO_READING };
}

/** The power of a battery; nothing for one that does not send both its voltage and current. */
function powerOf({ voltage, current }: Battery): Reading<number> {
  return voltage.received && current.received ? powerFrom(voltage, current) : NO_READING;
}

const sum = (values: number[]): number => values.reduce((total, value) => total + value, 0);
const average = (values: number[]): number => sum(values) / values.length;

/**
 * A reading of a bank, from the one of its batteries. A battery that never sent it is left out; there is no
 * value while one has none, since a total without it is wrong.
 */
function total(readings: readonly Reading<number>[], compute: (values: number[]) => number, unit = ''): Reading<number> {
  const sent = readings.filter(reading => reading.received);
  return sent.length ? combine<number[], number>(sent, (...values) => compute(values), unit) : NO_READING;
}

/** What a bank shows, from its batteries. */
function bankReadings({ batteryIds, connectionMode }: BmsBankConfig, batteries: readonly Battery[]): BatteryReadings {
  const members = batteries.filter(({ id }) => batteryIds.includes(id));
  const series = connectionMode === 'series';
  const remaining = total(members.map(member => member.remaining), sum, 'Ah');
  // Batteries in series have no common voltage: it shows only to say which one is in a zone.
  const voltage = mostSevere(members.map(member => member.voltage));
  return {
    soc: bankCharge(members, remaining),
    current: total(members.map(member => member.current), series ? average : sum, 'A'),
    power: total(members.map(powerOf), sum, 'W'),
    voltage: mostSevereState([voltage.state]) ? voltage : NO_READING,
    temperature: mostSevere(members.map(member => member.temperature)),
    time: total(members.map(member => member.time), series ? values => Math.min(...values) : average),
    remaining
  };
}

/** The charge of a bank in percent: from its capacities, else the average of its batteries. */
function bankCharge(members: readonly Battery[], remaining: Reading<number>): Reading<number> {
  const capacity = total(members.map(member => member.actual), sum).value || total(members.map(member => member.nominal), sum).value;
  const charge = total(members.map(member => member.soc), average, '%');
  const worked: Reading<number> = remaining.value !== null && capacity
    ? { ...remaining, value: clamp01(remaining.value / capacity) * 100, unit: '%' } : NO_READING;
  return { ...firstLive(worked, charge), state: charge.state };
}

/** The reading in the most severe zone, stale or not, else any with a value; of equal ones, a live one first. */
function mostSevere(readings: readonly Reading<number>[]): Reading<number> {
  const withValue = readings.filter(reading => reading.value !== null);
  const worst = mostSevereState(withValue.map(reading => reading.state));
  return firstLive(NO_READING, ...withValue.filter(reading => !worst || reading.state === worst));
}

const RING_LENGTH = 2 * Math.PI * 42;

function batteryView(id: string, name: string, isBank: boolean, readings: BatteryReadings): BatteryView {
  const { soc, current, power, temperature, time, remaining } = readings;
  const percent = soc.value === null ? null : Math.round(soc.value);
  const amps = current.value;
  const charging = amps !== null && amps > 0.2;
  const timeText = hoursMinutes(time.value, charging);
  return {
    ...readings,
    id, name, isBank,
    socText: percent === null ? '--' : `${percent}`,
    socColor: zoneColorVar(soc.state) ?? 'var(--value-color)',
    // Segment i is lit from (i + 1) * 10 - 5 %: 75-84 % lights 8 of 10.
    litSegments: percent === null ? 0 : Math.max(0, Math.min(10, Math.floor((percent + 5) / 10))),
    ringDash: `${(percent ?? 0) / 100 * RING_LENGTH} 1000`,
    stateText: amps === null ? '' : charging ? 'Charging' : amps < -0.2 ? 'Discharging' : 'Idle',
    // In the widget colour while charging.
    stateColor: charging ? 'var(--value-color)' : 'var(--kip-contrast-dim-color)',
    timeText,
    // Nothing to mask without a time to show.
    time: timeText ? time : NO_READING,
    details: [
      { reading: power, decimals: 0 },
      { reading: temperature, decimals: 1 },
      { reading: remaining.value ? remaining : NO_READING, decimals: (remaining.value ?? 0) < 100 ? 1 : 0 }
    ]
  };
}

/** '5 h 12 m left' / '1 h 05 m to full' from seconds; empty when unknown. */
function hoursMinutes(seconds: number | null, charging: boolean): string {
  if (seconds === null || seconds <= 0) return '';
  // Round the total minutes first, so 59.98 min reads 1 h 00 m, never 0 h 60 m.
  const minutes = Math.round(seconds / 60);
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')} m ${charging ? 'to full' : 'left'}`;
}
