import { Component, DestroyRef, OnDestroy, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DataService, IPathUpdateWithPath } from '../../core/services/data.service';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { States, TState } from '../../core/interfaces/signalk-interfaces';
import { mostSevereState } from '../../core/utils/zone-state.util';
import { UnitsService } from '../../core/services/units.service';
import { resolveZoneAwareColor } from '../../core/utils/themeColors.utils';
import { NgTemplateOutlet } from '@angular/common';
import { WidgetTitleComponent } from '../../core/components/widget-title/widget-title.component';
import { getElectricalWidgetFamilyDescriptor } from '../../core/contracts/electrical-widget-family.contract';
import type { ElectricalTrackedDevice, IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import type { ITheme } from '../../core/services/app-service';
import type { ChargerSnapshot } from './widget-charger.types';
import { CHARGE_STAGES, chargeStageLabel, chargeStageStep } from '../shared/charge-stage';
import { controlColors } from '../shared/control-colors';
import { formatTemperature, unitColor } from '../shared/electrical-format';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

@Component({
  selector: 'widget-charger',
  templateUrl: './widget-charger.component.html',
  styleUrl: './widget-charger.component.scss',
  imports: [NgTemplateOutlet, WidgetTitleComponent],
})
export class WidgetChargerComponent implements OnDestroy {
  private static readonly CHARGER_DESCRIPTOR = getElectricalWidgetFamilyDescriptor('widget-charger');
  private static readonly SELF_ROOT_PATH = (() => {
    const root = WidgetChargerComponent.CHARGER_DESCRIPTOR?.selfRootPath;
    if (!root) throw new Error('[WidgetChargerComponent] Descriptor missing or selfRootPath not set; check widget registration.');
    return root;
  })();
  private static readonly ROOT_PATTERN = `${WidgetChargerComponent.SELF_ROOT_PATH}.*`;
  private static readonly PATH_REGEX = new RegExp(`^${escapeRegex(WidgetChargerComponent.SELF_ROOT_PATH)}\\.([^.]+)\\.(.+)$`);
  private static readonly PATH_BATCH_WINDOW_MS = 500;

  public static readonly DEFAULT_CONFIG: IWidgetSvcConfig = {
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
  private readonly data = inject(DataService);
  private readonly units = inject(UnitsService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly pendingPathUpdates = new Map<string, { id: string; key: string; source: string | null; value: unknown; state: TState | null }>();
  private pathBatchTimerId: number | null = null;
  private initialPathPaintDone = false;

  protected readonly discoveredChargerIds = signal<string[]>([]);
  protected readonly trackedDevices = signal<ElectricalTrackedDevice[]>([]);
  protected readonly chargersByKey = signal<Record<string, ChargerSnapshot>>({});

  protected readonly visibleChargerKeys = computed(() => {
    const tracked = this.trackedDevices();
    if (tracked.length) return tracked.map(d => d.key);
    const map = this.chargersByKey();
    const ids = new Set(this.discoveredChargerIds());
    const keys = Object.keys(map)
      .filter(key => {
        const snapshot = map[key];
        return !!snapshot && ids.has(snapshot.id);
      })
      .sort((a, b) => a.localeCompare(b));

    // If a source-qualified key exists for an id, suppress the legacy plain-id key.
    const hasQualifiedKeyById = new Map<string, boolean>();
    keys.forEach(key => {
      const snapshot = map[key];
      if (!snapshot) return;
      if (key !== snapshot.id) {
        hasQualifiedKeyById.set(snapshot.id, true);
      }
    });

    return keys.filter(key => {
      const snapshot = map[key];
      if (!snapshot) return false;
      if (key !== snapshot.id) return true;
      return !hasQualifiedKeyById.get(snapshot.id);
    });
  });

  protected readonly visibleChargers = computed<ChargerSnapshot[]>(() => {
    const keys = this.visibleChargerKeys();
    const map = this.chargersByKey();
    return keys.map(key => map[key]).filter((item): item is ChargerSnapshot => !!item);
  });

  protected readonly hasChargers = computed(() => this.visibleChargers().length > 0);

  protected readonly layout = computed(() => this.runtime.options()?.chargerLayout === 'cards' ? 'cards' : 'rows');
  /** Labels of the stage strip. Read when rendering: in the unit-test bundle the shared constant is still unset when the component is created. */
  protected get stageNames(): typeof CHARGE_STAGES {
    return CHARGE_STAGES;
  }

  protected readonly modernItems = computed<ModernChargerItem[]>(() => {
    const theme = this.theme();
    const ignoreZones = this.ignoreZones();
    const titles = this.titles();
    const colors = this.colors();
    const widgetColor = colors.color;
    return this.visibleChargers().map(c => {
      const key = c.deviceKey ?? c.id;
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
        key,
        name: titles[key] ?? c.name ?? c.id,
        stageText,
        stageIndex,
        stageColor: fault ? resolveZoneAwareColor(States.Alarm, widgetColor, theme, false) : stageIndex >= 0 ? widgetColor : 'var(--kip-contrast-dim-color)',
        voltageColor,
        voltageUnitColor: unitColor(voltageColor, colors, theme),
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
  /** Widget colour (readings, stages) and its dim tone (title), from the KIP palette. */
  protected readonly colors = computed(() => controlColors(this.colorRole(), this.theme()));
  protected readonly labelColor = computed(() => this.colors().dim);

  /** What the titles depend on, so they rebuild only when a name, id or source changes, not on every reading. */
  private readonly titleSources = computed(
    () => this.visibleChargers().map(({ id, name, source, deviceKey }) => ({ id, name, source, deviceKey })),
    { equal: (a, b) => a.length === b.length && a.every((x, i) => x.id === b[i].id && x.name === b[i].name && x.source === b[i].source && x.deviceKey === b[i].deviceKey) }
  );

  /** Display name per charger key; adds the source when two chargers share an id. */
  protected readonly titles = computed<Record<string, string>>(() => {
    const chargers = this.titleSources();
    const idCount = new Map<string, number>();
    chargers.forEach(charger => idCount.set(charger.id, (idCount.get(charger.id) ?? 0) + 1));

    const titles: Record<string, string> = {};
    for (const charger of chargers) {
      const showSource = !!charger.source && (idCount.get(charger.id) ?? 0) > 1;
      titles[charger.deviceKey ?? charger.id] = this.resolveTitleText(charger, showSource);
    }
    return titles;
  });

  constructor() {
    effect(() => {
      const cfg = this.runtime.options();
      if (!cfg) {
        return;
      }

      untracked(() => this.applyConfig(cfg));
    });

    const chargerTrees = [
      this.data.subscribePathTreeWithInitial(WidgetChargerComponent.ROOT_PATTERN)
    ];

    let hasInitialUpdates = false;
    for (const tree of chargerTrees) {
      if (!tree.initial.length) {
        continue;
      }

      hasInitialUpdates = true;
      for (const update of tree.initial) {
        this.enqueuePathUpdate(update, true);
      }
    }

    if (hasInitialUpdates) {
      this.flushPendingPathUpdates();
      this.initialPathPaintDone = true;
    }

    for (const tree of chargerTrees) {
      tree.live$
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe(update => {
          this.enqueuePathUpdate(update);
        });
    }
  }

  ngOnDestroy(): void {
    if (this.pathBatchTimerId !== null) {
      clearTimeout(this.pathBatchTimerId);
      this.pathBatchTimerId = null;
    }
  }

  private applyConfig(cfg: IWidgetSvcConfig): void {
    const trackedDevices = this.normalizeTrackedDevices(cfg.charger?.trackedDevices);
    this.trackedDevices.set(trackedDevices);
    this.reprojectSnapshotsToDeviceKeys(trackedDevices);
  }

  private normalizeTrackedDevices(value: unknown): ElectricalTrackedDevice[] {
    if (!Array.isArray(value)) {
      return [];
    }

    const devices = new Map<string, ElectricalTrackedDevice>();
    value.forEach(item => {
      if (!item || typeof item !== 'object') {
        return;
      }

      const candidate = item as { id?: unknown; source?: unknown; key?: unknown };
      const id = this.normalizeOptionalString(candidate.id);
      const source = this.normalizeOptionalString(candidate.source);
      if (!id || !source) {
        return;
      }

      const key = this.normalizeOptionalString(candidate.key) ?? `${id}||${source}`;
      devices.set(key, { id, source, key });
    });

    return [...devices.values()].sort((left, right) => left.key.localeCompare(right.key));
  }

  private buildIdToDeviceKeysMap(): Map<string, string[]> {
    const map = new Map<string, string[]>();
    this.trackedDevices().forEach(device => {
      const existing = map.get(device.id) ?? [];
      existing.push(device.key);
      map.set(device.id, existing);
    });
    return map;
  }

  private reprojectSnapshotsToDeviceKeys(devices: ElectricalTrackedDevice[]): void {
    if (!devices.length) return;

    const idToKeys = new Map<string, string[]>();
    const devicesByKey = new Map<string, ElectricalTrackedDevice>();
    devices.forEach(d => {
      const existing = idToKeys.get(d.id) ?? [];
      existing.push(d.key);
      idToKeys.set(d.id, existing);
      devicesByKey.set(d.key, d);
    });

    this.chargersByKey.update(current => {
      let next = current;
      let changed = false;

      idToKeys.forEach((keys, id) => {
        const sourceSnapshot = current[id];
        if (!sourceSnapshot) return;

        for (const deviceKey of keys) {
          if (current[deviceKey]) continue;
          const trackedDevice = devicesByKey.get(deviceKey);
          if (!changed) { next = { ...current }; changed = true; }
          next[deviceKey] = { ...sourceSnapshot, source: trackedDevice?.source ?? null, deviceKey };
        }

        if (next[id] && (next[id].deviceKey === undefined || next[id].deviceKey === id)) {
          if (!changed) {
            next = { ...current };
            changed = true;
          }
          delete next[id];
        }
      });

      return changed ? next : current;
    });
  }

  private normalizeOptionalString(value: unknown): string | null {
    if (typeof value !== 'string') {
      return null;
    }

    const normalized = value.trim();
    return normalized.length > 0 ? normalized : null;
  }

  private enqueuePathUpdate(update: IPathUpdateWithPath, fromInitial = false): void {
    const parsed = this.parsePath(update.path);
    if (!parsed) {
      return;
    }

    const value = update.update?.data?.value ?? null;
    const state = update.update?.state ?? null;
    const source = this.extractUpdateSource(update);
    const updateKey = `${parsed.id}::${source ?? '*'}::${parsed.key}`;
    this.pendingPathUpdates.set(updateKey, { id: parsed.id, key: parsed.key, source, value, state });

    if (fromInitial) {
      return;
    }

    if (!this.initialPathPaintDone) {
      this.initialPathPaintDone = true;
      this.flushPendingPathUpdates();
      return;
    }

    if (this.pathBatchTimerId !== null) {
      return;
    }

    this.pathBatchTimerId = window.setTimeout(() => {
      this.pathBatchTimerId = null;
      this.flushPendingPathUpdates();
    }, WidgetChargerComponent.PATH_BATCH_WINDOW_MS);
  }

  private parsePath(path: string): { id: string; key: string } | null {
    const match = path.match(WidgetChargerComponent.PATH_REGEX);
    if (!match) {
      return null;
    }

    return { id: match[1], key: match[2] };
  }

  private flushPendingPathUpdates(): void {
    if (!this.pendingPathUpdates.size) {
      return;
    }

    const updates = Array.from(this.pendingPathUpdates.values());
    this.pendingPathUpdates.clear();

    const uniqueIds = new Set(updates.map(update => update.id));
    uniqueIds.forEach(id => this.trackDiscoveredCharger(id));

    const idToKeys = this.buildIdToDeviceKeysMap();
    const trackedDevicesByKey = new Map<string, ElectricalTrackedDevice>();
    this.trackedDevices().forEach(device => trackedDevicesByKey.set(device.key, device));

    this.chargersByKey.update(current => {
      let nextState = current;
      let changed = false;

      for (const update of updates) {
        const affectedKeys = idToKeys.get(update.id);
        const isTracked = !!affectedKeys?.length;
        let keysToUpdate: string[] = [];

        if (isTracked) {
          if (update.source) {
            const exactDeviceKey = `${update.id}||${update.source}`;
            keysToUpdate = affectedKeys?.includes(exactDeviceKey) ? [exactDeviceKey] : [];
          } else {
            keysToUpdate = affectedKeys ?? [];
          }
        } else {
          keysToUpdate = [update.source ? `${update.id}||${update.source}` : update.id];
        }

        for (const key of keysToUpdate) {
          const trackedDevice = isTracked ? trackedDevicesByKey.get(key) : null;
          const existing = nextState[key] ?? {
            id: update.id,
            source: trackedDevice?.source ?? update.source ?? null,
            deviceKey: isTracked || update.source ? key : undefined
          };
          const next = { ...existing } as ChargerSnapshot;
          const fieldChanged = this.applyValue(next, update.key, update.value, update.state);

          if (!fieldChanged) {
            continue;
          }

          const derivedPower = next.rawPower != null
            ? next.rawPower
            : (next.voltage != null && next.current != null ? next.voltage * next.current : null);
          if (derivedPower != null) {
            next.power = Number.isFinite(derivedPower) ? derivedPower : null;
          } else {
            next.power = null;
          }

          if (next.rawPower == null) {
            next.powerState = mostSevereState([next.voltageState, next.currentState]);
          }

          if (!changed) {
            nextState = { ...nextState };
            changed = true;
          }

          nextState[key] = next;
        }
      }

      return changed ? nextState : current;
    });
  }

  private extractUpdateSource(update: IPathUpdateWithPath): string | null {
    const sourceFromUpdate = this.normalizeOptionalString((update as { source?: unknown }).source);
    if (sourceFromUpdate) {
      return sourceFromUpdate;
    }

    const sourceFromData = this.normalizeOptionalString((update.update?.data as { source?: unknown } | undefined)?.source);
    return sourceFromData ?? null;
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

  private resolveTitleText(charger: Pick<ChargerSnapshot, 'id' | 'name' | 'source'>, includeSource = false): string {
    const baseTitle = charger.name || `Charger ${charger.id}`;
    if (!includeSource || !charger.source) {
      return baseTitle;
    }

    return `${baseTitle} [${charger.source}]`;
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
  /** Zone-aware colours of the readings (and the dim tone for the voltage unit). */
  voltageColor: string;
  voltageUnitColor: string;
  currentColor: string;
  extraColor: string;
  voltageText: string;
  currentText: string;
  extraText: string;
}
