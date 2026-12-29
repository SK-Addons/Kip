import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, input } from '@angular/core';
import { paletteColorVar } from '../../core/theme/theme-colors.util';
import type { ITheme } from '../../core/theme/theme.service';
import { trackedDeviceIds } from '../../core/utils/tracked-devices.util';
import { widgetConfig } from '../../core/widget/widget-config';
import { combine, NO_READING, type Reading } from '../../core/widget/widget-reading';
import { CHARGE_STAGES, chargeStageLabel, chargeStageStep } from '../../widget-kit/devices/charge-stage';
import { type Device, type DeviceMetrics, deviceReadings } from '../../widget-kit/devices/device-readings';
import { WidgetLayoutComponent } from '../../widget-kit/layout/widget-layout/widget-layout.component';
import { WidgetValueComponent } from '../../widget-kit/layout/widget-value/widget-value.component';
import { StaleGroupDirective } from '../../widget-kit/stale/stale-group.directive';
import type { StaleInput } from '../../widget-kit/stale/stale-reading';
import { StaleReadingDirective } from '../../widget-kit/stale/stale-reading.directive';
import { DEFAULT_CONFIG, PATHS } from './widget-charger.config';

/** What the widget shows of each charger. */
const METRICS = {
  name: { path: 'name', type: 'text', descriptive: true },
  voltage: { path: ['output.voltage', 'voltage'], unit: 'V' },
  current: { path: 'current', unit: 'A' },
  power: { path: 'power', unit: 'W' },
  temperature: { path: 'temperature', userUnit: 'Temperature' },
  stage: { path: ['chargingMode', 'mode', 'modeState'], type: 'text' },
  ledAbsorption: { path: 'leds.absorption', type: 'flag' },
  ledBulk: { path: 'leds.bulk', type: 'flag' },
  ledFloat: { path: 'leds.float', type: 'flag' },
  ledInverter: { path: 'leds.inverter', type: 'flag' },
  ledLowBattery: { path: 'leds.lowBattery', type: 'flag' },
  ledMains: { path: 'leds.mains', type: 'flag' },
  ledOverload: { path: 'leds.overload', type: 'flag' },
  ledTemperature: { path: 'leds.temperature', type: 'flag' }
} satisfies DeviceMetrics;

type Charger = Device<typeof METRICS>;

/** The LEDs that name the stage of a charger without a charging mode, in the order the lit ones are listed. */
const LED_LABELS = [
  ['ledAbsorption', 'Absorption'], ['ledBulk', 'Bulk'], ['ledFloat', 'Float'], ['ledInverter', 'Inverter'],
  ['ledLowBattery', 'Low Battery'], ['ledMains', 'Mains'], ['ledOverload', 'Overload'], ['ledTemperature', 'Temperature']
] as const satisfies readonly (readonly [keyof Charger, string])[];

/** The LEDs of a fault: while one is lit, the stage takes the alarm colour. */
const FAULT_LEDS = ['ledOverload', 'ledLowBattery', 'ledTemperature'] as const satisfies readonly (keyof Charger)[];

/** A charger as the rows and cards show it. */
interface ChargerView {
  id: string;
  name: string;
  stageText: string;
  /** Step on the strip (see chargeStageStep): 0-2, 3 for stages after float, -1 for off / inverting / ... */
  stageIndex: number;
  stageColor: string;
  stageStale: StaleInput;
  voltage: Reading<number>;
  current: Reading<number>;
  /** Power and temperature, the ones there are. */
  details: Reading<number>[];
}

@Component({
  selector: 'widget-charger',
  templateUrl: './widget-charger.component.html',
  styleUrl: './widget-charger.component.scss',
  imports: [NgTemplateOutlet, StaleGroupDirective, StaleReadingDirective, WidgetLayoutComponent, WidgetValueComponent],
})
export class WidgetChargerComponent {
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  private readonly config = widgetConfig(DEFAULT_CONFIG);
  private readonly chargers = deviceReadings(PATHS, METRICS, () => trackedDeviceIds(this.config().charger?.trackedDevices));

  protected readonly layout = computed(() => this.config().chargerLayout === 'cards' ? 'cards' : 'rows');
  protected readonly colorRole = computed(() => this.config().color ?? 'contrast');
  /** Colour of the readings and stages. */
  protected readonly color = computed(() => paletteColorVar(this.colorRole()));
  protected readonly views = computed(() => this.chargers().map(chargerView));
  /** Widget title: the charger's name when there is one charger, else 'Chargers'. */
  protected readonly title = computed(() => {
    const views = this.views();
    return views.length === 1 ? views[0].name : 'Chargers';
  });

  /** Labels of the stage strip. Read when rendering: in the unit-test bundle the shared constant is still unset when the component is created. */
  protected get stageNames(): typeof CHARGE_STAGES {
    return CHARGE_STAGES;
  }
}

function chargerView(charger: Charger): ChargerView {
  const { voltage, current } = charger;
  const { text: stageText, stale: stageStale } = stageOf(charger);
  const stageIndex = chargeStageStep(stageText);
  const fault = FAULT_LEDS.some(led => charger[led].value === true && !charger[led].staleness.stale);
  const stageColor = stageIndex >= 0 ? 'var(--value-color)' : 'var(--kip-contrast-dim-color)';
  return {
    id: charger.id,
    name: charger.name.value || `Charger ${charger.id}`,
    stageText,
    stageIndex,
    stageColor: fault ? 'var(--kip-zone-alarm-color)' : stageColor,
    // A live fault stays visible.
    stageStale: fault ? false : stageStale,
    voltage,
    current,
    details: [powerOf(charger), charger.temperature].filter(reading => reading.value !== null)
  };
}

/** The stage: from the charging mode, else from the lit LEDs. What is live goes before what is stale. */
function stageOf(charger: Charger): { text: string; stale: StaleInput } {
  const mode = { text: chargeStageLabel(charger.stage.value), stale: charger.stage.staleness.stale };
  if (mode.text && !mode.stale) return mode;
  const lit = LED_LABELS.filter(([led]) => charger[led].value === true);
  const live = lit.filter(([led]) => !charger[led].staleness.stale);
  if (!live.length && mode.text) return mode;
  const text = (live.length ? live : lit).map(([, label]) => label).join(' / ');
  return { text, stale: text ? !live.length : NO_READING };
}

/** The power sent, else the one worked out from the voltage and current, also when only that one is live. */
function powerOf({ power, voltage, current }: Charger): Reading<number> {
  if (power.value !== null && !power.staleness.stale) return power;
  const worked = combine([voltage, current], (volts, amps) => volts * amps, 'W');
  return power.value !== null && (worked.value === null || worked.staleness.stale) ? power : worked;
}
