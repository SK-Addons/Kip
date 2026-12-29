import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, effect, input, signal, untracked } from '@angular/core';
import type { ITheme } from '../../core/theme/theme.service';
import { paletteColorVar, zoneColorVar } from '../../core/theme/theme-colors.util';
import { formatNumber } from '../../core/utils/number-format.util';
import { trackedDeviceIds } from '../../core/utils/tracked-devices.util';
import { widgetConfig } from '../../core/widget/widget-config';
import { firstLive, type Reading } from '../../core/widget/widget-reading';
import { chargeStageLabel, chargeStageStep } from '../../widget-kit/devices/charge-stage';
import { type Device, type DeviceMetrics, deviceReadings, powerFrom } from '../../widget-kit/devices/device-readings';
import { clamp01, positiveOrNull } from '../../widget-kit/devices/electrical-format';
import { type WidgetDetail, WidgetDetailsComponent } from '../../widget-kit/layout/widget-details/widget-details.component';
import { WidgetLayoutComponent } from '../../widget-kit/layout/widget-layout/widget-layout.component';
import { WidgetValueComponent } from '../../widget-kit/layout/widget-value/widget-value.component';
import { StaleGroupDirective } from '../../widget-kit/stale/stale-group.directive';
import { StaleReadingDirective } from '../../widget-kit/stale/stale-reading.directive';
import { DEFAULT_CONFIG, PATHS } from './widget-solar-charger.config';

/** On or off, or a word of the unit's own. */
const LOAD_PATHS = ['load', 'loadState', 'load.state', 'controller.load', 'controller.loadState', 'controller.load.state'];

/** What the widget shows of each unit. Renogy controllers use `controller.*`, `solar.*` and `charge.status`. */
const METRICS = {
  name: { path: ['name', 'controller.name'], type: 'text', descriptive: true },
  mode: { path: ['chargingMode', 'controller.chargingMode', 'controllerMode', 'controller.controllerMode', 'charge.status'], type: 'text' },
  panelVoltage: { path: ['panelVoltage', 'controller.panelVoltage', 'solar.voltage'], unit: 'V' },
  panelCurrent: { path: ['panelCurrent', 'controller.panelCurrent', 'solar.current'], unit: 'A' },
  panelPower: { path: ['panelPower', 'controller.panelPower', 'solar.power'], unit: 'W' },
  voltage: { path: ['voltage', 'controller.voltage'], unit: 'V' },
  current: { path: ['current', 'controller.current'], unit: 'A' },
  power: { path: ['power', 'controller.power'], unit: 'W' },
  temperature: { path: ['temperature', 'controller.temperature'], userUnit: 'Temperature' },
  today: { path: ['yieldToday', 'controller.yieldToday'], unit: 'kWh' },
  yesterday: { path: ['yieldYesterday', 'controller.yieldYesterday'], unit: 'kWh', descriptive: true },
  load: { path: LOAD_PATHS, type: 'flag' },
  loadText: { path: LOAD_PATHS, type: 'text' },
  loadCurrent: { path: ['loadCurrent', 'controller.loadCurrent'], unit: 'A' }
} satisfies DeviceMetrics;

type SolarUnit = Device<typeof METRICS>;

/** A unit as the flow and the arc show it. */
interface SolarView extends Pick<SolarUnit, 'id' | 'mode' | 'panelVoltage' | 'current' | 'today' | 'yesterday' | 'loadCurrent'> {
  name: string;
  stageText: string;
  stageColor: string;
  /** Of the panels, else to the battery for a unit that says nothing of its panels. */
  power: Reading<number>;
  powerColor: string;
  /** `of 400 W`, when the user gave the power of the array. */
  ratedText: string;
  /** What the arc is full at: the power of the array, else today's peak (`peak 380 W`). */
  scaleText: string;
  /** Arc fill, 0-100. */
  arcPct: number;
  panelDetails: WidgetDetail[];
  batteryDetails: WidgetDetail[];
  todayPct: number;
  yesterdayPct: number;
  /** On or Off, else the word the unit sends. */
  load: Reading<string>;
}

@Component({
  selector: 'widget-solar-charger',
  templateUrl: './widget-solar-charger.component.html',
  styleUrl: './widget-solar-charger.component.scss',
  imports: [NgTemplateOutlet, StaleGroupDirective, StaleReadingDirective, WidgetDetailsComponent, WidgetLayoutComponent, WidgetValueComponent]
})
export class WidgetSolarChargerComponent {
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  private readonly config = widgetConfig(DEFAULT_CONFIG);
  private readonly units = deviceReadings(PATHS, METRICS, () => trackedDeviceIds(this.config().solarCharger?.trackedDevices));
  /** Highest power seen today per unit (resets at local midnight). */
  private readonly peaks = signal<Record<string, { day: string; watts: number }>>({});

  protected readonly layout = computed(() => this.config().solarLayout === 'arc' ? 'arc' : 'flow');
  protected readonly colorRole = computed(() => this.config().color ?? 'contrast');
  /** Colour of the readings, yield bars and flow arrows. */
  protected readonly color = computed(() => paletteColorVar(this.colorRole()));
  protected readonly views = computed(() => {
    const options = this.config().solarCharger?.optionsById;
    const peaks = this.peaks();
    const day = today();
    return this.units().map(unit => {
      const peak = peaks[unit.id];
      return solarView(unit, positiveOrNull(options?.[unit.id]?.arrayRatedPowerW), peak?.day === day ? peak.watts : 0);
    });
  });
  /** One unit: the widget title names it, so its row or card does not repeat the name. */
  protected readonly single = computed(() => this.views().length === 1);
  protected readonly title = computed(() => this.single() ? this.views()[0].name : 'Solar Chargers');

  constructor() {
    effect(() => {
      const units = this.units();
      untracked(() => units.forEach(unit => this.keepPeak(unit)));
    });
  }

  private keepPeak(unit: SolarUnit): void {
    const { value: watts, staleness } = powerOf(unit);
    if (watts === null || staleness.stale) return;
    const day = today();
    const peak = this.peaks()[unit.id];
    if (peak?.day !== day || watts > peak.watts) this.peaks.update(peaks => ({ ...peaks, [unit.id]: { day, watts } }));
  }
}

const today = (): string => new Date().toDateString();

/** The power of the panels: the one sent, else the one worked out. */
function panelPowerOf({ panelPower, panelVoltage, panelCurrent }: SolarUnit): Reading<number> {
  return firstLive(panelPower, powerFrom(panelVoltage, panelCurrent));
}

/** The power a unit shows first: of its panels, else to its battery. Not the same thing, so a stale one does not give way. */
function powerOf(unit: SolarUnit, panel = panelPowerOf(unit)): Reading<number> {
  return panel.value !== null ? panel : firstLive(unit.power, powerFrom(unit.voltage, unit.current));
}

function solarView(unit: SolarUnit, rated: number | null, peak: number): SolarView {
  const panelPower = panelPowerOf(unit);
  const power = powerOf(unit, panelPower);
  const scale = rated ?? peak;
  const yieldMax = Math.max(unit.today.value ?? 0, unit.yesterday.value ?? 0) || 1;
  const ratedText = rated ? `of ${formatNumber(rated, 0)} W` : '';
  const { load } = unit;
  return {
    ...unit,
    name: unit.name.value || `Solar ${unit.id}`,
    stageText: chargeStageLabel(unit.mode.value),
    // In the widget colour while charging.
    stageColor: chargeStageStep(unit.mode.value) >= 0 ? 'var(--value-color)' : 'var(--kip-contrast-dim-color)',
    power,
    powerColor: zoneColorVar(power.state) ?? 'var(--value-color)',
    ratedText,
    scaleText: ratedText || (peak > 0 ? `peak ${formatNumber(peak, 0)} W` : ''),
    arcPct: power.value === null || scale <= 0 ? 0 : clamp01(power.value / scale) * 100,
    panelDetails: [{ reading: unit.panelCurrent, decimals: 1 }, { reading: panelPower, decimals: 0 }],
    batteryDetails: [{ reading: unit.voltage, decimals: 1 }, { reading: unit.temperature, decimals: 1 }],
    todayPct: (unit.today.value ?? 0) / yieldMax * 100,
    yesterdayPct: (unit.yesterday.value ?? 0) / yieldMax * 100,
    load: load.value === null ? unit.loadText : { ...load, value: load.value ? 'On' : 'Off' }
  };
}
