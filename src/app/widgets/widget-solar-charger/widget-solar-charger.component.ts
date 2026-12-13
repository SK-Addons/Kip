import { NgTemplateOutlet } from '@angular/common';
import { chargeStageStep } from '../shared/charge-stage';
import { Component, DestroyRef, OnDestroy, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { dimColor, getColors, resolveZoneAwareColor } from '../../core/utils/themeColors.utils';
import { mostSevereState } from '../../core/utils/zone-state.util';
import { WidgetTitleComponent } from '../../core/components/widget-title/widget-title.component';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { DataService, IPathUpdateWithPath } from '../../core/services/data.service';
import { UnitsService } from '../../core/services/units.service';
import type { ITheme } from '../../core/services/app-service';
import { TState } from '../../core/interfaces/signalk-interfaces';
import type { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import type { ElectricalTrackedDevice, SolarChargerSnapshot, SolarOptionConfig, SolarWidgetConfig } from './widget.solar-charger.types';
import { getElectricalWidgetFamilyDescriptor } from '../../core/contracts/electrical-widget-family.contract';

@Component({
  selector: 'widget-solar-charger',
  templateUrl: './widget-solar-charger.component.html',
  styleUrl: './widget-solar-charger.component.scss',
  imports: [NgTemplateOutlet, WidgetTitleComponent]
})
export class WidgetSolarChargerComponent implements OnDestroy {
  private static readonly SOLAR_DESCRIPTOR = getElectricalWidgetFamilyDescriptor('widget-solar-charger');
  private static readonly SELF_ROOT_PATH = (() => {
    const root = WidgetSolarChargerComponent.SOLAR_DESCRIPTOR?.selfRootPath;
    if (!root) throw new Error('[WidgetSolarChargerComponent] Descriptor missing or selfRootPath not set; check widget registration.');
    return root;
  })();
  private static readonly ROOT_PATTERN = `${WidgetSolarChargerComponent.SELF_ROOT_PATH}.*`;

  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  public static readonly DEFAULT_CONFIG: IWidgetSvcConfig = {
    color: 'contrast',
    ignoreZones: false,
    solarLayout: 'flow',
    solarCharger: {
      trackedDevices: [],
      optionsById: {},
    }
  };

  private static readonly PATH_BATCH_WINDOW_MS = 500;

  protected readonly runtime = inject(WidgetRuntimeDirective);
  private readonly data = inject(DataService);
  private readonly units = inject(UnitsService);
  private readonly destroyRef = inject(DestroyRef);

  /** Widget title: the unit's name when there is one unit, else 'Solar Chargers'. */
  protected readonly displayLabel = computed(() => {
    const solarUnits = this.visibleSolarUnits();
    if (solarUnits.length !== 1) {
      return 'Solar Chargers';
    }

    return this.resolveTitleText(solarUnits[0]);
  });
  protected readonly labelColor = computed(() => {
    const theme = this.theme();
    return theme ? getColors(this.colorRole(), theme).dim : 'var(--kip-contrast-dim-color)';
  });

  private pathBatchTimerId: number | null = null;
  private initialPathPaintDone = false;
  private readonly pendingPathUpdates = new Map<string, { id: string; key: string; value: unknown; state: TState | null }>();

  protected readonly discoveredSolarIds = signal<string[]>([]);
  protected readonly trackedDevices = signal<ElectricalTrackedDevice[]>([]);
  protected readonly optionsById = signal<Record<string, SolarOptionConfig>>({});
  protected readonly chargersByKey = signal<Record<string, SolarChargerSnapshot>>({});

  protected readonly visibleSolarKeys = computed(() => {
    const tracked = this.trackedDevices();
    if (tracked.length) return tracked.map(device => device.key);
    const map = this.chargersByKey();
    const ids = new Set(this.discoveredSolarIds());
    return Object.keys(map)
      .filter(key => {
        const snapshot = map[key];
        return !!snapshot && ids.has(snapshot.id);
      })
      .sort((left, right) => left.localeCompare(right));
  });

  protected readonly visibleSolarUnits = computed<SolarChargerSnapshot[]>(() => {
    const keys = this.visibleSolarKeys();
    const map = this.chargersByKey();
    return keys.map(key => map[key]).filter((item): item is SolarChargerSnapshot => !!item);
  });

  protected readonly colorRole = computed(() => this.runtime.options()?.color ?? 'contrast');
  protected readonly ignoreZones = computed(() => this.runtime.options()?.ignoreZones ?? false);

  protected readonly hasChargers = computed(() => this.visibleSolarUnits().length > 0);

  /** Widget colour for the yield bars and flow arrows. */
  protected readonly accentColor = computed(() => {
    const theme = this.theme();
    return theme ? getColors(this.colorRole(), theme).color : 'var(--kip-contrast-color)';
  });
  protected readonly layout = computed(() => this.runtime.options()?.solarLayout === 'arc' ? 'arc' : 'flow');

  /** Highest panel power seen today per unit key (resets at local midnight). */
  private readonly peaks = signal<Record<string, { day: string; watts: number }>>({});

  protected readonly modernItems = computed<ModernSolarItem[]>(() => {
    const theme = this.theme();
    const options = this.optionsById();
    const peaks = this.peaks();
    const ignoreZones = this.ignoreZones();
    const widgetColor = this.accentColor();
    // Readings take their zone colour while in a zone, as in KIP.
    const zoneColor = (state: TState | null | undefined, base: string) => resolveZoneAwareColor(state, base, theme, ignoreZones);
    const dim = 'var(--kip-contrast-dim-color)';
    return this.visibleSolarUnits().map(s => {
      const key = s.deviceKey ?? s.id;
      const mode = s.chargingMode ?? s.controllerMode ?? '';
      // State in the widget colour while charging (dim otherwise).
      const charging = chargeStageStep(mode) >= 0;
      // The big reading is panel power, else battery power; it takes the zone colour of what it shows
      // (panel current when panel power is derived from V x I, as KIP did).
      const panelPower = s.panelPower ?? s.rawPanelPower ?? null;
      const power = panelPower ?? s.power ?? s.rawBatteryPower ?? null;
      const powerColor = zoneColor(panelPower != null ? s.panelPowerState ?? s.panelCurrentState : s.currentState, widgetColor);
      const today = s.yieldToday ?? null;
      const yesterday = s.yieldYesterday ?? null;
      const yieldMax = Math.max(today ?? 0, yesterday ?? 0) || 1;
      // Arc scale: the array's rated power when set, else today's peak so far.
      const rated = options[s.id]?.arrayRatedPowerW ?? null;
      const peak = peaks[key]?.day === new Date().toDateString() ? peaks[key].watts : 0;
      const scale = rated && rated > 0 ? rated : peak;
      const join = (...parts: string[]) => parts.filter(Boolean).join(' · ');
      return {
        key,
        name: this.resolveTitleText(s),
        stateText: mode ? mode.charAt(0).toUpperCase() + mode.slice(1) : '',
        stateColor: charging ? widgetColor : dim,
        powerColor,
        powerUnitColor: dimColor(powerColor, theme),
        panelMainColor: zoneColor(s.panelVoltageState, widgetColor),
        panelSubColor: zoneColor(mostSevereState([s.panelCurrentState, s.panelTemperatureState]), dim),
        batteryMainColor: zoneColor(s.currentState, widgetColor),
        batterySubColor: zoneColor(mostSevereState([s.voltageState, s.temperatureState]), dim),
        loadColor: zoneColor(s.loadCurrentState, dim),
        powerText: power == null ? '--' : power.toFixed(0),
        ratedText: rated ? `of ${rated} W` : '',
        arcPct: power == null || !(scale > 0) ? 0 : Math.max(0, Math.min(100, (power / scale) * 100)),
        scaleText: rated ? `of ${rated} W` : scale > 0 ? `peak ${scale.toFixed(0)} W` : '',
        panelMain: s.panelVoltage == null ? '-- V' : `${s.panelVoltage.toFixed(1)} V`,
        panelSub: join(s.panelCurrent != null ? `${s.panelCurrent.toFixed(1)} A` : '', s.panelPower != null ? `${s.panelPower.toFixed(0)} W` : ''),
        batteryMain: s.current == null ? '-- A' : `${s.current.toFixed(1)} A`,
        batterySub: join(s.voltage != null ? `${s.voltage.toFixed(1)} V` : '', s.temperature != null ? this.formatTemperature(s.temperature) : ''),
        loadText: s.load == null && s.loadCurrent == null ? '' : join(`Load ${this.formatRelayState(s.load ?? null) || '--'}`, s.loadCurrent != null ? `${s.loadCurrent.toFixed(1)} A` : ''),
        todayText: today == null ? '--' : `${today.toFixed(1)} kWh`,
        yesterdayText: yesterday == null ? '--' : `${yesterday.toFixed(1)} kWh`,
        todayPct: today == null ? 0 : (today / yieldMax) * 100,
        yesterdayPct: yesterday == null ? 0 : (yesterday / yieldMax) * 100,
      };
    });
  });

  constructor() {
    // Today's peak panel power per unit, the arc's scale when no array rating is set.
    effect(() => {
      const units = this.visibleSolarUnits();
      untracked(() => {
        const day = new Date().toDateString();
        const peaks = { ...this.peaks() };
        let changed = false;
        for (const s of units) {
          const watts = s.panelPower ?? s.rawPanelPower ?? s.power ?? s.rawBatteryPower ?? null;
          if (watts == null) continue;
          const key = s.deviceKey ?? s.id;
          const prev = peaks[key];
          if (!prev || prev.day !== day || watts > prev.watts) {
            peaks[key] = { day, watts: prev && prev.day === day ? Math.max(prev.watts, watts) : watts };
            changed = true;
          }
        }
        if (changed) this.peaks.set(peaks);
      });
    });

    effect(() => {
      const cfg = this.runtime.options();
      if (!cfg) return;
      untracked(() => {
        this.applyConfig(cfg);
      });
    });

    const solarTree = this.data.subscribePathTreeWithInitial(WidgetSolarChargerComponent.ROOT_PATTERN);

    if (solarTree.initial.length) {
      for (const update of solarTree.initial) {
        this.enqueuePathUpdate(update, true);
      }
      this.flushPendingPathUpdates();
      this.initialPathPaintDone = true;
    }

    solarTree.live$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(update => {
        this.enqueuePathUpdate(update);
      });
  }

  ngOnDestroy(): void {
    if (this.pathBatchTimerId !== null) {
      clearTimeout(this.pathBatchTimerId);
      this.pathBatchTimerId = null;
    }
  }

  private applyConfig(cfg: IWidgetSvcConfig): void {
    const solarCfg = this.resolveSolarConfig(cfg);
    this.trackedDevices.set(solarCfg.trackedDevices ?? []);
    this.reprojectSnapshotsToDeviceKeys(solarCfg.trackedDevices ?? []);
    this.optionsById.set(solarCfg.optionsById ?? {});
  }

  private resolveSolarConfig(cfg: IWidgetSvcConfig): SolarWidgetConfig {
    const solar = cfg.solarCharger;
    const trackedDevices = this.normalizeTrackedDevices(solar?.trackedDevices);
    const optionsById = this.normalizeOptionsById(solar?.optionsById);

    return {
      trackedDevices,
      optionsById
    };
  }

  private normalizeTrackedDevices(value: unknown): ElectricalTrackedDevice[] {
    if (!Array.isArray(value)) {
      return [];
    }

    const devices = new Map<string, ElectricalTrackedDevice>();
    value.forEach(item => {
      if (typeof item === 'string') {
        const id = item.trim();
        if (!id) return;
        const key = `${id}||default`;
        devices.set(key, { id, source: 'default', key });
        return;
      }

      if (!item || typeof item !== 'object') {
        return;
      }

      const candidate = item as { id?: unknown; source?: unknown; key?: unknown };
      const id = typeof candidate.id === 'string' ? candidate.id.trim() : '';
      const source = typeof candidate.source === 'string' ? candidate.source.trim() : 'default';
      if (!id || !source) {
        return;
      }

      const key = typeof candidate.key === 'string' && candidate.key.trim().length > 0
        ? candidate.key.trim()
        : `${id}||${source}`;

      devices.set(key, { id, source, key });
    });

    return [...devices.values()].sort((left, right) => left.key.localeCompare(right.key));
  }

  private reprojectSnapshotsToDeviceKeys(devices: ElectricalTrackedDevice[]): void {
    if (!devices.length) return;

    const idToKeys = new Map<string, string[]>();
    devices.forEach(device => {
      const existing = idToKeys.get(device.id) ?? [];
      existing.push(device.key);
      idToKeys.set(device.id, existing);
    });

    this.chargersByKey.update(current => {
      let next = current;
      let changed = false;

      idToKeys.forEach((keys, id) => {
        const sourceSnapshot = current[id];
        if (!sourceSnapshot) return;

        for (const deviceKey of keys) {
          if (current[deviceKey]) continue;
          const trackedDevice = devices.find(device => device.key === deviceKey);
          if (!changed) { next = { ...current }; changed = true; }
          next[deviceKey] = { ...sourceSnapshot, source: trackedDevice?.source ?? null, deviceKey };
        }

        if (changed && next[id]?.deviceKey === undefined) {
          delete next[id];
        }
      });

      return changed ? next : current;
    });
  }

  private normalizeOptionsById(value: unknown): Record<string, SolarOptionConfig> {
    if (!value || typeof value !== 'object') {
      return {};
    }

    const entries = Object.entries(value as Record<string, unknown>);
    const next: Record<string, SolarOptionConfig> = {};

    entries.forEach(([id, rawOption]) => {
      const normalizedId = this.normalizeOptionalString(id);
      if (!normalizedId) {
        return;
      }

      const arrayRatedPowerW = (rawOption as { arrayRatedPowerW?: unknown })?.arrayRatedPowerW;
      next[normalizedId] = {
        arrayRatedPowerW: typeof arrayRatedPowerW === 'number' && Number.isFinite(arrayRatedPowerW)
          ? arrayRatedPowerW
          : null
      };
    });

    return next;
  }

  private normalizeOptionalString(value: unknown): string | null {
    if (typeof value !== 'string') {
      return null;
    }

    const normalized = value.trim();
    return normalized.length > 0 ? normalized : null;
  }

  private enqueuePathUpdate(update: IPathUpdateWithPath, fromInitial = false): void {
    const match = this.parseSolarPath(update.path);
    if (!match) return;

    const { id, key } = match;
    const value = update.update?.data?.value ?? null;
    const state = update.update?.state ?? null;
    const updateKey = `${id}::${key}`;
    this.pendingPathUpdates.set(updateKey, { id, key, value, state });

    if (fromInitial) return;

    if (!this.initialPathPaintDone) {
      this.initialPathPaintDone = true;
      this.flushPendingPathUpdates();
      return;
    }

    if (this.pathBatchTimerId !== null) return;
    this.pathBatchTimerId = window.setTimeout(() => {
      this.pathBatchTimerId = null;
      this.flushPendingPathUpdates();
    }, WidgetSolarChargerComponent.PATH_BATCH_WINDOW_MS);
  }

  private flushPendingPathUpdates(): void {
    if (!this.pendingPathUpdates.size) return;

    const updates = Array.from(this.pendingPathUpdates.values());
    this.pendingPathUpdates.clear();

    const uniqueIds = new Set(updates.map(update => update.id));
    uniqueIds.forEach(id => this.trackDiscoveredSolar(id));

    this.chargersByKey.update(current => {
      let nextState = current;
      let hasChanges = false;

      const tracked = this.trackedDevices();
      const hasTracked = tracked.length > 0;
      const idToTracked = new Map<string, string[]>();
      if (hasTracked) {
        tracked.forEach(device => {
          const existing = idToTracked.get(device.id) ?? [];
          existing.push(device.key);
          idToTracked.set(device.id, existing);
        });
      }

      for (const update of updates) {
        const targetKeys = hasTracked
          ? (idToTracked.get(update.id) ?? [])
          : [update.id];

        for (const targetKey of targetKeys) {
          const trackedDevice = tracked.find(device => device.key === targetKey);
          const existing = nextState[targetKey] ?? {
            id: update.id,
            source: trackedDevice?.source ?? null,
            deviceKey: hasTracked ? targetKey : undefined
          } as SolarChargerSnapshot;
          const next = { ...existing } as SolarChargerSnapshot;
          const changed = this.applyChargerValue(next, update.key, update.value, update.state);

          let derivedChanged = false;
          const batteryPower = this.resolvePowerValue(next.rawBatteryPower, next.voltage, next.current);
          if (!Object.is(next.power, batteryPower)) {
            next.power = batteryPower;
            derivedChanged = true;
          }

          const panelPower = this.resolvePowerValue(next.rawPanelPower, next.panelVoltage, next.panelCurrent);
          if (!Object.is(next.panelPower, panelPower)) {
            next.panelPower = panelPower;
            derivedChanged = true;
          }

          if (!changed && !derivedChanged) continue;

          if (!hasChanges) {
            nextState = { ...nextState };
            hasChanges = true;
          }

          nextState[targetKey] = next;
        }
      }

      return hasChanges ? nextState : current;
    });
  }

  private parseSolarPath(path: string): { id: string; key: string } | null {
    const match = path.match(/self\.electrical\.solar\.([^.]+)\.(.+)$/);
    if (!match) return null;
    const id = match[1];
    const rawKey = match[2];
    const key = this.normalizeSolarMetricKey(rawKey);
    return { id, key };
  }

  private normalizeSolarMetricKey(rawKey: string): string {
    // Transform Renogy to specs/Victron paths
    // Strip controller prefix if present
    if (rawKey.startsWith('controller.')) {
      return rawKey.slice('controller.'.length);
    }

    switch (rawKey) {
      // Transform Renogy to specs/Victron paths
      case 'solar.power':
        return 'panelPower';
      case 'solar.voltage':
        return 'panelVoltage';
      case 'solar.current':
        return 'panelCurrent';
      case 'solar.temperature':
        return 'panelTemperature';
      case 'charge.status':
        return 'controllerMode';
      default:
        return rawKey;
    }
  }

  private trackDiscoveredSolar(id: string): void {
    const ids = this.discoveredSolarIds();
    if (ids.includes(id)) return;
    this.discoveredSolarIds.set([...ids, id].sort());
  }

  private applyChargerValue(charger: SolarChargerSnapshot, key: string, value: unknown, state: TState | null): boolean {
    switch (key) {
      case 'name': return this.setValue(charger, 'name', this.toStringValue(value));
      case 'location': return this.setValue(charger, 'location', this.toStringValue(value));
      case 'associatedBus': return this.setValue(charger, 'associatedBus', this.toStringValue(value));
      case 'voltage': {
        const nextValue = this.toNumber(value, 'V');
        const stateChanged = !Object.is(charger.voltageState ?? null, state ?? null);
        if (Object.is(charger.voltage, nextValue) && !stateChanged) return false;
        charger.voltage = nextValue;
        charger.voltageState = state;
        return true;
      }
      case 'current': {
        const nextValue = this.toNumber(value, 'A');
        const stateChanged = !Object.is(charger.currentState ?? null, state ?? null);
        if (Object.is(charger.current, nextValue) && !stateChanged) return false;
        charger.current = nextValue;
        charger.currentState = state;
        return true;
      }
      case 'power': return this.setPowerPathValue(charger, 'rawBatteryPower', value);
      case 'temperature': {
        const nextValue = this.toNumber(value, this.units.getDefaults().Temperature);
        const stateChanged = !Object.is(charger.temperatureState ?? null, state ?? null);
        if (Object.is(charger.temperature, nextValue) && !stateChanged) return false;
        charger.temperature = nextValue;
        charger.temperatureState = state;
        return true;
      }
      case 'chargingAlgorithm': return this.setValue(charger, 'chargingAlgorithm', this.toStringValue(value));
      case 'chargerRole': return this.setValue(charger, 'chargerRole', this.toStringValue(value));
      case 'chargingMode': return this.setValue(charger, 'chargingMode', this.toStringValue(value));
      case 'setpointVoltage': return this.setValue(charger, 'setpointVoltage', this.toNumber(value, 'V'));
      case 'setpointCurrent': return this.setValue(charger, 'setpointCurrent', this.toNumber(value, 'A'));
      case 'controllerMode': return this.setValue(charger, 'controllerMode', this.toStringValue(value));
      case 'panelVoltage': {
        const nextValue = this.toNumber(value, 'V');
        const stateChanged = !Object.is(charger.panelVoltageState ?? null, state ?? null);
        if (Object.is(charger.panelVoltage, nextValue) && !stateChanged) return false;
        charger.panelVoltage = nextValue;
        charger.panelVoltageState = state;
        return true;
      }
      case 'panelCurrent': {
        const nextValue = this.toNumber(value, 'A');
        const stateChanged = !Object.is(charger.panelCurrentState ?? null, state ?? null);
        if (Object.is(charger.panelCurrent, nextValue) && !stateChanged) return false;
        charger.panelCurrent = nextValue;
        charger.panelCurrentState = state;
        return true;
      }
      case 'panelPower': {
        const nextValue = this.toNumber(value, 'W');
        const stateChanged = !Object.is(charger.panelPowerState ?? null, state ?? null);
        if (Object.is(charger.rawPanelPower, nextValue) && !stateChanged) return false;
        charger.rawPanelPower = nextValue;
        charger.panelPowerState = state;
        return true;
      }
      case 'yieldToday': return this.setValue(charger, 'yieldToday', this.toNumber(value, 'kWh'));
      case 'yieldYesterday': return this.setValue(charger, 'yieldYesterday', this.toNumber(value, 'kWh'));
      case 'panelTemperature': {
        const nextValue = this.toNumber(value, this.units.getDefaults().Temperature);
        const stateChanged = !Object.is(charger.panelTemperatureState ?? null, state ?? null);
        if (Object.is(charger.panelTemperature, nextValue) && !stateChanged) return false;
        charger.panelTemperature = nextValue;
        charger.panelTemperatureState = state;
        return true;
      }
      case 'load':
      case 'loadState':
      case 'load.state':
        return this.setValue(charger, 'load', value as string | number | boolean | null);
      case 'loadCurrent': {
        const nextValue = this.toNumber(value, 'A');
        const stateChanged = !Object.is(charger.loadCurrentState ?? null, state ?? null);
        if (Object.is(charger.loadCurrent, nextValue) && !stateChanged) return false;
        charger.loadCurrent = nextValue;
        charger.loadCurrentState = state;
        return true;
      }
      default:
        return false;
    }
  }

  private setPowerPathValue(charger: SolarChargerSnapshot, key: 'rawBatteryPower' | 'rawPanelPower', value: unknown): boolean {
    const parsedValue = this.toNumber(value, 'W');
    return this.setValue(charger, key, parsedValue);
  }

  private setValue<K extends keyof SolarChargerSnapshot>(snapshot: SolarChargerSnapshot, key: K, value: SolarChargerSnapshot[K]): boolean {
    if (Object.is(snapshot[key], value)) return false;
    snapshot[key] = value;
    return true;
  }

  private resolvePowerValue(pathPower: number | null | undefined, voltage: number | null | undefined, current: number | null | undefined): number | undefined {
    if (pathPower != null) {
      return pathPower;
    }

    if (voltage != null && current != null) {
      return voltage * current;
    }

    return undefined;
  }

  private resolveTitleText(solar: SolarChargerSnapshot): string {
    return solar.name || `Solar ${solar.id}`;
  }

  private toNumber(value: unknown, unit: string): number | null {
    if (value == null || typeof value !== 'number') return null;
    return this.units.convertToUnit(unit, value) ?? value;
  }

  private toStringValue(value: unknown): string | null {
    if (typeof value === 'string') return value;
    if (value == null) return null;
    return `${value}`;
  }

  private formatTemperature(value: number | null | undefined): string {
    if (value === null) return '--';
    if (value === undefined) return '';
    return `${value.toFixed(1)} ${this.units.getDefaults().Temperature === 'celsius' ? '°C' : '°F'}`;
  }

  private formatRelayState(value: string | number | boolean | null | undefined): string {
    if (value === null) return '--';
    if (value === undefined) return '';
    if (typeof value === 'boolean') return value ? 'On' : 'Off';
    if (typeof value === 'number') return value > 0 ? 'On' : 'Off';
    return value;
  }

}

/** View model for the power / flow layouts. */
interface ModernSolarItem {
  key: string;
  name: string;
  stateText: string;
  stateColor: string;
  /** Zone-aware colours of the readings (the power's unit one tone lower). */
  powerColor: string;
  powerUnitColor: string;
  panelMainColor: string;
  panelSubColor: string;
  batteryMainColor: string;
  batterySubColor: string;
  loadColor: string;
  powerText: string;
  ratedText: string;
  /** Arc fill, 0-100: power against the rated array power, else today's peak. */
  arcPct: number;
  /** Arc scale caption: 'of 400 W' (rated) or 'peak 380 W' (today). */
  scaleText: string;
  panelMain: string;
  panelSub: string;
  batteryMain: string;
  batterySub: string;
  loadText: string;
  todayText: string;
  yesterdayText: string;
  todayPct: number;
  yesterdayPct: number;
}
