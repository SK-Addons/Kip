import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import type { IPathUpdate } from '../../core/services/data.service';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { WidgetDataDirective } from '../../core/directives/widget-data.directive';
import { States, TState } from '../../core/interfaces/signalk-interfaces';
import { mostSevereState } from '../../core/utils/zone-state.util';
import { UnitsService } from '../../core/services/units.service';
import { resolveZoneAwareColor } from '../../core/utils/themeColors.utils';
import { NgTemplateOutlet } from '@angular/common';
import { WidgetLayoutComponent } from '../../widget-kit/layout/widget-layout/widget-layout.component';
import { getElectricalWidgetFamilyDescriptor } from '../../core/contracts/electrical-widget-family.contract';
import type { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import type { ITheme } from '../../core/services/app-service';
import type { ChargerSnapshot } from './widget-charger.types';
import { CHARGE_STAGES, chargeStageLabel, chargeStageStep } from '../../widget-kit/devices/charge-stage';
import { controlColors } from '../../widget-kit/controls/control-colors';
import { formatTemperature } from '../../widget-kit/devices/electrical-format';
import { DEVICE_PATHS_KEY, deviceDiscoveryPath, isDeviceShown } from '../../widget-kit/devices/device-discovery';
import { trackedDeviceIds } from '../../core/utils/tracked-devices.util';
import { sameItems } from '../../widget-kit/devices/device-discovery';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

@Component({
  selector: 'widget-charger',
  templateUrl: './widget-charger.component.html',
  styleUrl: './widget-charger.component.scss',
  imports: [NgTemplateOutlet, WidgetLayoutComponent],
})
export class WidgetChargerComponent {
  private static readonly CHARGER_DESCRIPTOR = getElectricalWidgetFamilyDescriptor('widget-charger');
  private static readonly SELF_ROOT_PATH = (() => {
    const root = WidgetChargerComponent.CHARGER_DESCRIPTOR?.selfRootPath;
    if (!root) throw new Error('[WidgetChargerComponent] Descriptor missing or selfRootPath not set; check widget registration.');
    return root;
  })();
  private static readonly ROOT_PATTERN = `${WidgetChargerComponent.SELF_ROOT_PATH}.*`;
  private static readonly PATH_REGEX = new RegExp(`^${escapeRegex(WidgetChargerComponent.SELF_ROOT_PATH)}\\.([^.]+)\\.(.+)$`);
  /** Live readings applyValue reads: their staleness counts for the widget. */
  private static readonly READING_KEYS: ReadonlySet<string> = new Set([
    'state', 'offReason', 'error', 'mode', 'modeState', 'modeNumber', 'chargingMode', 'chargingModeNumber',
    'output.voltage', 'input.voltage', 'voltage', 'current', 'power', 'temperature', 'leds.absorption', 'leds.bulk',
    'leds.float', 'leds.inverter', 'leds.lowBattery', 'leds.mains', 'leds.overload', 'leds.temperature'
  ]);
  /** Descriptive values applyValue reads, often sent once: applied, but their staleness does not count. */
  private static readonly DESCRIPTIVE_KEYS: ReadonlySet<string> = new Set(['name', 'location', 'associatedBus']);

  public static readonly DEFAULT_CONFIG: IWidgetSvcConfig = {
    paths: { [DEVICE_PATHS_KEY]: deviceDiscoveryPath(WidgetChargerComponent.ROOT_PATTERN, 'Chargers') },
    color: 'contrast',
    ignoreZones: false,
    chargerLayout: 'rows',
    charger: {
      trackedDevices: [],
      optionsById: {}
    }
  };

  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  private readonly runtime = inject(WidgetRuntimeDirective);
  private readonly streams = inject(WidgetDataDirective);
  private readonly units = inject(UnitsService);

  protected readonly discoveredChargerIds = signal<string[]>([]);
  /** Ids of the selected devices; empty shows every discovered one. */
  protected readonly trackedIds = signal<string[]>([]);
  /** One snapshot per device id: its data comes from the widget's one source. */
  protected readonly chargersById = signal<Record<string, ChargerSnapshot>>({});

  /** The ids shown: the selected devices, else every discovered one. */
  protected readonly visibleChargerIds = computed(() => {
    const tracked = this.trackedIds();
    if (tracked.length) return tracked;
    const map = this.chargersById();
    return this.discoveredChargerIds().filter(id => !!map[id]);
  });

  protected readonly visibleChargers = computed<ChargerSnapshot[]>(() => {
    const map = this.chargersById();
    return this.visibleChargerIds().map(id => map[id]).filter((item): item is ChargerSnapshot => !!item);
  }, { equal: sameItems });

  protected readonly hasChargers = computed(() => this.visibleChargers().length > 0);

  protected readonly layout = computed(() => this.runtime.options()?.chargerLayout === 'cards' ? 'cards' : 'rows');
  /** Labels of the stage strip. Read when rendering: in the unit-test bundle the shared constant is still unset when the component is created. */
  protected get stageNames(): typeof CHARGE_STAGES {
    return CHARGE_STAGES;
  }

  protected readonly modernItems = computed<ModernChargerItem[]>(() => {
    const theme = this.theme();
    const ignoreZones = this.ignoreZones();
    const colors = this.colors();
    const widgetColor = colors.color;
    return this.visibleChargers().map(c => {
      const stageText = this.resolveStageText(c);
      const stageIndex = chargeStageStep(stageText);
      // A fault LED (overload, low battery, temperature) shows the stage chip in the alarm colour.
      const fault = !!(c.ledsOverload || c.ledsLowBattery || c.ledsTemperature);
      const voltage = c.outputVoltage ?? c.voltage;
      // Readings take their zone colour while in a zone, as in KIP; stages use the widget colour
      // (dim when off / inverting).
      const voltageColor = resolveZoneAwareColor(c.outputVoltage != null ? c.outputVoltageState : c.voltageState, widgetColor, theme, ignoreZones);
      const currentColor = resolveZoneAwareColor(c.currentState, widgetColor, theme, ignoreZones);
      return {
        key: c.id,
        name: this.resolveTitleText(c),
        stageText,
        stageIndex,
        stageColor: fault ? resolveZoneAwareColor(States.Alarm, widgetColor, theme, false) : stageIndex >= 0 ? widgetColor : 'var(--kip-contrast-dim-color)',
        voltageColor,
        currentColor,
        extraColor: resolveZoneAwareColor(mostSevereState([c.powerState, c.temperatureState]), 'var(--kip-contrast-dim-color)', theme, ignoreZones),
        voltageText: voltage == null ? '--' : voltage.toFixed(1),
        currentText: c.current == null ? '-- A' : `${c.current.toFixed(1)} A`,
        extraText: [c.power != null ? `${c.power.toFixed(0)} W` : '', formatTemperature(this.units, c.temperature, 0)]
          .filter(Boolean).join(' · '),
      };
    });
  });
  protected readonly colorRole = computed(() => this.runtime.options()?.color ?? 'contrast');
  protected readonly ignoreZones = computed(() => this.runtime.options()?.ignoreZones ?? false);
  /** Widget title: the charger's name when there is one charger, else 'Chargers'. */
  protected readonly displayLabel = computed(() => {
    const chargers = this.visibleChargers();
    if (chargers.length !== 1) {
      return 'Chargers';
    }

    return this.resolveTitleText(chargers[0]);
  });
  /** Widget colour (readings, stages) and its dim tone, from the KIP palette. */
  protected readonly colors = computed(() => controlColors(this.colorRole(), this.theme()));

  constructor() {
    effect(() => {
      const cfg = this.runtime.options();
      if (!cfg) {
        return;
      }

      untracked(() => this.applyConfig(cfg));
    });

    effect(() => {
      if (!this.runtime.options()) return;
      untracked(() => this.observeChargers());
    });
  }

  private applyConfig(cfg: IWidgetSvcConfig): void {
    this.trackedIds.set(trackedDeviceIds(cfg.charger?.trackedDevices));
  }

  /**
   * Observes the charger paths. The directive delivers the known ones at once, then each path's
   * latest update once per sample. Observing again (config change) keeps the subscription.
   */
  private observeChargers(): void {
    this.streams.observe(DEVICE_PATHS_KEY, (update, path) => this.onPathUpdate(path, update));
  }

  private parsePath(path: string): { id: string; key: string } | null {
    const match = path.match(WidgetChargerComponent.PATH_REGEX);
    if (!match) {
      return null;
    }

    return { id: match[1], key: match[2] };
  }

  /**
   * One charger path update, applied to its device's snapshot. Returns whether
   * the widget uses the path: a reading, of a charger it shows.
   */
  private onPathUpdate(path: string, update: IPathUpdate): boolean {
    const parsed = this.parsePath(path);
    if (!parsed) {
      return false;
    }

    const { id, key: metric } = parsed;
    const value = update.data?.value ?? null;
    const state = update.state ?? null;
    this.trackDiscoveredCharger(id);
    const reading = WidgetChargerComponent.READING_KEYS.has(metric);
    if (!reading && !WidgetChargerComponent.DESCRIPTIVE_KEYS.has(metric)) {
      return false;
    }

    this.chargersById.update(current => {
      const next = { ...(current[id] ?? { id }) } as ChargerSnapshot;
      if (!this.applyValue(next, metric, value, state)) {
        return current;
      }

      const derivedPower = next.rawPower != null
        ? next.rawPower
        : (next.voltage != null && next.current != null ? next.voltage * next.current : null);
      next.power = derivedPower != null && Number.isFinite(derivedPower) ? derivedPower : null;

      if (next.rawPower == null) {
        next.powerState = mostSevereState([next.voltageState, next.currentState]);
      }

      return { ...current, [id]: next };
    });
    // With a selection, a charger it does not name is stored but not shown.
    return reading && isDeviceShown(this.trackedIds(), id);
  }

  private trackDiscoveredCharger(id: string): void {
    const ids = this.discoveredChargerIds();
    if (ids.includes(id)) {
      return;
    }

    this.discoveredChargerIds.set([...ids, id].sort((left, right) => left.localeCompare(right)));
  }

  private applyValue(snapshot: ChargerSnapshot, key: string, value: unknown, state: TState | null): boolean {
    switch (key) {
      case 'name':
        return this.setValue(snapshot, 'name', this.toStringValue(value));
      case 'location':
        return this.setValue(snapshot, 'location', this.toStringValue(value));
      case 'associatedBus':
        return this.setValue(snapshot, 'associatedBus', this.toStringValue(value));
      case 'state':
        return this.setMetricValue(snapshot, 'state', 'stateState', this.toStringValue(value), state);
      case 'offReason':
        return this.setMetricValue(snapshot, 'offReason', 'offReasonState', this.toStringValue(value), state);
      case 'error':
        return this.setMetricValue(snapshot, 'error', 'errorState', this.toStringValue(value), state);
      case 'mode':
        return this.setMetricValue(snapshot, 'mode', 'modeState', this.toStringValue(value), state);
      case 'modeState':
        return this.setMetricValue(snapshot, 'mode', 'modeState', this.toStringValue(value), state);
      case 'modeNumber':
        return this.setMetricValue(snapshot, 'modeNumber', 'modeNumberState', this.toNumber(value, ''), state);
      case 'chargingMode':
        return this.setMetricValue(snapshot, 'chargingMode', 'chargingModeState', this.toStringValue(value), state);
      case 'chargingModeNumber':
        return this.setMetricValue(snapshot, 'chargingModeNumber', 'chargingModeNumberState', this.toNumber(value, ''), state);
      case 'output.voltage': {
        const nextVoltage = this.toNumber(value, 'V');
        const outputChanged = this.setMetricValue(snapshot, 'outputVoltage', 'outputVoltageState', nextVoltage, state);
        const voltageChanged = this.setMetricValue(snapshot, 'voltage', 'voltageState', nextVoltage, state);
        return outputChanged || voltageChanged;
      }
      case 'input.voltage':
        return this.setMetricValue(snapshot, 'inputVoltage', 'inputVoltageState', this.toNumber(value, 'V'), state);
      case 'voltage':
        return this.setMetricValue(snapshot, 'voltage', 'voltageState', this.toNumber(value, 'V'), state);
      case 'current':
        return this.setMetricValue(snapshot, 'current', 'currentState', this.toNumber(value, 'A'), state);
      case 'power':
        return this.setMetricValue(snapshot, 'rawPower', 'powerState', this.toNumber(value, 'W'), state);
      case 'temperature':
        return this.setMetricValue(snapshot, 'temperature', 'temperatureState', this.toNumber(value, this.units.getDefaults().Temperature), state);
      case 'leds.absorption':
        return this.setMetricValue(snapshot, 'ledsAbsorption', 'ledsAbsorptionState', this.toBoolean(value), state);
      case 'leds.bulk':
        return this.setMetricValue(snapshot, 'ledsBulk', 'ledsBulkState', this.toBoolean(value), state);
      case 'leds.float':
        return this.setMetricValue(snapshot, 'ledsFloat', 'ledsFloatState', this.toBoolean(value), state);
      case 'leds.inverter':
        return this.setMetricValue(snapshot, 'ledsInverter', 'ledsInverterState', this.toBoolean(value), state);
      case 'leds.lowBattery':
        return this.setMetricValue(snapshot, 'ledsLowBattery', 'ledsLowBatteryState', this.toBoolean(value), state);
      case 'leds.mains':
        return this.setMetricValue(snapshot, 'ledsMains', 'ledsMainsState', this.toBoolean(value), state);
      case 'leds.overload':
        return this.setMetricValue(snapshot, 'ledsOverload', 'ledsOverloadState', this.toBoolean(value), state);
      case 'leds.temperature':
        return this.setMetricValue(snapshot, 'ledsTemperature', 'ledsTemperatureState', this.toBoolean(value), state);
      default:
        return false;
    }
  }

  private setValue<K extends keyof ChargerSnapshot>(
    target: ChargerSnapshot,
    key: K,
    nextValue: ChargerSnapshot[K]
  ): boolean {
    if (Object.is(target[key], nextValue)) {
      return false;
    }

    target[key] = nextValue;
    return true;
  }

  private setMetricValue<K extends keyof ChargerSnapshot, S extends keyof ChargerSnapshot>(
    target: ChargerSnapshot,
    key: K,
    stateKey: S,
    nextValue: ChargerSnapshot[K],
    state: TState | null
  ): boolean {
    const valueChanged = !Object.is(target[key], nextValue);
    const stateChanged = !Object.is(target[stateKey], state);
    if (!valueChanged && !stateChanged) {
      return false;
    }

    target[key] = nextValue;
    target[stateKey] = state as ChargerSnapshot[S];
    return true;
  }

  private resolveTitleText(charger: Pick<ChargerSnapshot, 'id' | 'name'>): string {
    return charger.name || `Charger ${charger.id}`;
  }

  /** Stage / mode for the modern layouts: charging mode, else mode, else every lit LED, as KIP showed them. */
  private resolveStageText(charger: ChargerSnapshot): string {
    return chargeStageLabel(charger.chargingMode ?? charger.mode)
      || LED_LABELS.filter(([led]) => charger[led] === true).map(([, label]) => label).join(' / ');
  }

  private toStringValue(value: unknown): string | null {
    return typeof value === 'string' ? value : null;
  }

  private toBoolean(value: unknown): boolean | null {
    if (typeof value === 'boolean') {
      return value;
    }

    if (typeof value === 'number') {
      if (value === 1) return true;
      if (value === 0) return false;
    }

    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (normalized === 'true' || normalized === '1' || normalized === 'on') return true;
      if (normalized === 'false' || normalized === '0' || normalized === 'off') return false;
    }

    return null;
  }

  private toNumber(value: unknown, unitHint: string): number | null {
    if (value == null || typeof value === 'boolean') {
      return null;
    }

    const rawNumber = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(rawNumber)) {
      return null;
    }

    const converted = this.units.convertToUnit(unitHint, rawNumber);
    return Number.isFinite(converted) ? converted : rawNumber;
  }
}

/** Charger LEDs and their labels, in the order KIP listed the lit ones. */
const LED_LABELS: readonly [keyof ChargerSnapshot, string][] = [
  ['ledsAbsorption', 'Absorption'], ['ledsBulk', 'Bulk'], ['ledsFloat', 'Float'],
  ['ledsInverter', 'Inverter'], ['ledsLowBattery', 'Low Battery'], ['ledsMains', 'Mains'],
  ['ledsOverload', 'Overload'], ['ledsTemperature', 'Temperature'],
];

/** View model for the rows / cards layouts. */
interface ModernChargerItem {
  key: string;
  name: string;
  stageText: string;
  /** Step on the strip (see chargeStageStep): 0-2, 3 for stages after float, -1 for off / inverting / ... */
  stageIndex: number;
  stageColor: string;
  /** Zone-aware colours of the readings. */
  voltageColor: string;
  currentColor: string;
  extraColor: string;
  voltageText: string;
  currentText: string;
  extraText: string;
}
