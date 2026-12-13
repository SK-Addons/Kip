import { Component, DestroyRef, OnDestroy, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { resolveZoneAwareColor } from '../../core/utils/themeColors.utils';
import { mostSevereState } from '../../core/utils/zone-state.util';
import { WidgetTitleComponent } from '../../core/components/widget-title/widget-title.component';
import { BmsBankConfig, BmsBankConnectionMode, BmsWidgetConfig, ElectricalTrackedDevice, IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { DataService, IPathUpdateWithPath } from '../../core/services/data.service';
import { UnitsService } from '../../core/services/units.service';
import { TState } from '../../core/interfaces/signalk-interfaces';
import { getElectricalWidgetFamilyDescriptor } from '../../core/contracts/electrical-widget-family.contract';
import type { BmsBankSummary, BmsBatterySnapshot, BmsReadingStates } from './widget.bms.types';
import { controlColors } from '../shared/control-colors';
import { formatTemperature, unitColor } from '../shared/electrical-format';
import type { ITheme } from '../../core/services/app-service';

@Component({
  selector: 'widget-bms',
  templateUrl: './widget-bms.component.html',
  styleUrl: './widget-bms.component.scss',
  imports: [WidgetTitleComponent]
})
export class WidgetBmsComponent implements OnDestroy {
  private static readonly BMS_DESCRIPTOR = getElectricalWidgetFamilyDescriptor('widget-bms');
  private static readonly ROOT_PATTERN = `${WidgetBmsComponent.BMS_DESCRIPTOR?.selfRootPath ?? 'self.electrical.batteries'}.*`;

  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  public static readonly DEFAULT_CONFIG: IWidgetSvcConfig = {
    color: 'contrast',
    ignoreZones: false,
    bmsLayout: 'rows',
    bms: {
      trackedDevices: [],
      groups: [],
      banks: []
    }
  };

  private static readonly PATH_BATCH_WINDOW_MS = 500;

  private readonly runtime = inject(WidgetRuntimeDirective);
  private readonly data = inject(DataService);
  private readonly units = inject(UnitsService);
  private readonly destroyRef = inject(DestroyRef);

  private pathBatchTimerId: number | null = null;
  private initialPathPaintDone = false;
  private readonly pendingPathUpdates = new Map<string, { id: string; key: string; value: unknown; state: TState | null }>();

  protected readonly discoveredBatteryIds = signal<string[]>([]);
  protected readonly trackedBatteryDeviceIds = signal<string[]>([]);
  protected readonly banks = signal<BmsBankConfig[]>([]);
  protected readonly batteries = signal<Record<string, BmsBatterySnapshot>>({});

  protected readonly visibleBatteryIds = computed(() => {
    const tracked = this.trackedBatteryDeviceIds();
    if (tracked.length) return tracked;
    return this.discoveredBatteryIds();
  });

  protected readonly visibleBatteries = computed<BmsBatterySnapshot[]>(() => {
    const ids = this.visibleBatteryIds();
    const map = this.batteries();
    return ids.map(id => map[id]).filter((item): item is BmsBatterySnapshot => !!item);
  });

  protected readonly bankSummaries = computed<BmsBankSummary[]>(() => {
    const banks = this.banks();
    const map = this.batteries();
    return banks.map(bank => this.buildBankSummary(bank, map));
  });

  protected readonly colorRole = computed(() => this.runtime.options()?.color ?? 'contrast');
  protected readonly ignoreZones = computed(() => this.runtime.options()?.ignoreZones ?? false);
  protected readonly displayLabel = computed(() => {
    const banks = this.bankSummaries();
    if (banks.length === 1) {
      return banks[0].name || 'Bank';
    }
    if (banks.length > 1) {
      return 'Batteries';
    }

    const batteries = this.visibleBatteries();
    if (batteries.length !== 1) {
      return 'Batteries';
    }

    return this.resolveBatteryTitleText(batteries[0]);
  });
  /** One battery or bank: the widget title names it, so its card / row doesn't repeat the name. */
  protected readonly single = computed(() => this.modernItems().length === 1);
  /** Widget colour (charge, readings) and its dim tone, from the KIP palette. */
  protected readonly colors = computed(() => controlColors(this.colorRole(), this.theme()));
  /** Title in the widget colour's dim tone, as other KIP widgets. */
  protected readonly labelColor = computed(() => this.colors().dim);

  protected readonly hasBatteries = computed(() => this.visibleBatteries().length > 0);
  /** Steps of the 10-segment charge bar; a segment is lit while its step is below the item's litSegments. */
  protected readonly segmentSteps = SEGMENT_STEPS;

  protected readonly layout = computed(() => this.runtime.options()?.bmsLayout === 'rings' ? 'rings' : 'rows');

  /** One entry per bank, then per battery not in a bank. */
  protected readonly modernItems = computed<ModernBatteryItem[]>(() => {
    const items: ModernBatteryItem[] = [];
    const banked = new Set<string>();

    for (const bank of this.bankSummaries()) {
      bank.batteryIds.forEach(id => banked.add(id));
      items.push(this.toModernItem({
        id: `bank:${bank.id}`, name: bank.name || `Bank ${bank.id}`, isBank: true,
        soc: bank.avgSoc, current: bank.totalCurrent, voltage: bank.voltage, power: bank.totalPower,
        temperature: bank.temperature, timeRemaining: bank.timeRemaining, states: bank.states,
        remainingCapacity: bank.remainingCapacity,
      }));
    }
    for (const b of this.visibleBatteries()) {
      if (banked.has(b.id)) continue;
      items.push(this.toModernItem({
        id: b.id, name: this.resolveBatteryTitleText(b), isBank: false,
        soc: b.stateOfCharge ?? null, current: b.current ?? null, voltage: b.voltage ?? null, power: b.power ?? null,
        temperature: b.temperature ?? null, timeRemaining: b.timeRemaining ?? null,
        states: { soc: b.stateOfChargeState, volts: b.voltageState, amps: b.currentState, temperature: b.temperatureState },
        remainingCapacity: b.capacityActual ? b.capacityRemaining ?? null : null,
      }));
    }
    return items;
  });

  constructor() {
    effect(() => {
      const cfg = this.runtime.options();
      if (!cfg) return;
        untracked(() => this.applyConfig(cfg));
    });

    const batteryTree = this.data.subscribePathTreeWithInitial(WidgetBmsComponent.ROOT_PATTERN);

    if (batteryTree.initial.length) {
      for (const update of batteryTree.initial) {
        this.enqueuePathUpdate(update, true);
      }
      this.flushPendingPathUpdates();
      this.initialPathPaintDone = true;
    }

    batteryTree.live$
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
    const bmsCfg = this.resolveBmsConfig(cfg);
    this.trackedBatteryDeviceIds.set([...new Set((bmsCfg.trackedDevices ?? []).map(device => device.id))]);
    this.banks.set(bmsCfg.banks);
  }

  private resolveBmsConfig(cfg: IWidgetSvcConfig): BmsWidgetConfig {
    const bms = cfg.bms;
    const trackedDevices = this.normalizeTrackedDevices(bms?.trackedDevices);
    const groupBanks = this.normalizeBanksFromGroups(bms?.groups);
    const legacyBanks = this.normalizeBanksFromLegacy(bms?.banks);

    return {
      trackedDevices,
      groups: groupBanks,
      banks: groupBanks.length > 0 ? groupBanks : legacyBanks
    };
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

      const candidate = item as Partial<ElectricalTrackedDevice>;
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

  private normalizeStringList(value: unknown): string[] {
    if (!Array.isArray(value)) {
      return [];
    }

    const ids = new Set<string>();
    value.forEach(item => {
      if (typeof item !== 'string') {
        return;
      }

      const normalized = item.trim();
      if (normalized.length > 0) {
        ids.add(normalized);
      }
    });

    return [...ids].sort((left, right) => left.localeCompare(right));
  }

  private normalizeBanksFromGroups(groups: unknown): BmsBankConfig[] {
    if (!Array.isArray(groups)) {
      return [];
    }

    return groups
      .map(group => {
        const id = this.normalizeOptionalString((group as { id?: unknown })?.id) ?? `bank-${Date.now()}`;
        const name = this.normalizeOptionalString((group as { name?: unknown })?.name) ?? id;
        const memberIds = this.normalizeStringList((group as { memberIds?: unknown })?.memberIds);
        return {
          id,
          name,
          batteryIds: memberIds,
          connectionMode: this.normalizeConnectionMode((group as { connectionMode?: unknown })?.connectionMode)
        };
      })
      .filter(bank => bank.id.length > 0);
  }

  private normalizeBanksFromLegacy(banks: unknown): BmsBankConfig[] {
    if (!Array.isArray(banks)) {
      return [];
    }

    return banks
      .map(bank => {
        const id = this.normalizeOptionalString((bank as { id?: unknown })?.id) ?? `bank-${Date.now()}`;
        const name = this.normalizeOptionalString((bank as { name?: unknown })?.name) ?? id;
        const batteryIds = this.normalizeStringList((bank as { batteryIds?: unknown })?.batteryIds);
        return {
          id,
          name,
          batteryIds,
          connectionMode: this.normalizeConnectionMode((bank as { connectionMode?: unknown })?.connectionMode)
        };
      })
      .filter(bank => bank.id.length > 0);
  }

  private normalizeOptionalString(value: unknown): string | null {
    if (typeof value !== 'string') {
      return null;
    }

    const normalized = value.trim();
    return normalized.length > 0 ? normalized : null;
  }

  private normalizeConnectionMode(mode: unknown): BmsBankConnectionMode {
    return mode === 'series' ? 'series' : 'parallel';
  }

  private enqueuePathUpdate(update: IPathUpdateWithPath, fromInitial = false): void {
    const match = this.parseBatteryPath(update.path);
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
    }, WidgetBmsComponent.PATH_BATCH_WINDOW_MS);
  }

  private flushPendingPathUpdates(): void {
    if (!this.pendingPathUpdates.size) return;

    const updates = Array.from(this.pendingPathUpdates.values());
    this.pendingPathUpdates.clear();

    const uniqueBatteryIds = new Set(updates.map(update => update.id));
    uniqueBatteryIds.forEach(id => this.trackDiscoveredBattery(id));

    this.batteries.update(current => {
      let nextState = current;
      let hasChanges = false;

      for (const update of updates) {
        const existing = nextState[update.id] ?? { id: update.id } as BmsBatterySnapshot;
        const next = { ...existing } as BmsBatterySnapshot;
        const valueChanged = this.applyBatteryValue(next, update.key, update.value, update.state);

        let powerChanged = false;
        if (next.voltage != null && next.current != null) {
          const power = Number.isFinite(next.voltage) && Number.isFinite(next.current)
            ? next.voltage * next.current
            : null;
          if (!Object.is(next.power, power)) {
            next.power = power;
            powerChanged = true;
          }
        }

        if (!valueChanged && !powerChanged) continue;

        if (!hasChanges) {
          nextState = { ...nextState };
          hasChanges = true;
        }

        nextState[update.id] = next;
      }

      return hasChanges ? nextState : current;
    });
  }

  private parseBatteryPath(path: string): { id: string; key: string } | null {
    const match = path.match(/self\.electrical\.batteries\.([^.]+)\.(.+)$/);
    if (!match) return null;
    return { id: match[1], key: match[2] };
  }

  private trackDiscoveredBattery(id: string): void {
    const ids = this.discoveredBatteryIds();
    if (ids.includes(id)) return;
    const next = [...ids, id].sort();
    this.discoveredBatteryIds.set(next);
  }

  private applyBatteryValue(battery: BmsBatterySnapshot, key: string, value: unknown, state: TState | null): boolean {
    switch (key) {
      case 'name': {
        const nextValue = value as string;
        if (battery.name === nextValue) return false;
        battery.name = nextValue;
        return true;
      }
      case 'location': {
        const nextValue = value as string;
        if (battery.location === nextValue) return false;
        battery.location = nextValue;
        return true;
      }
      case 'associatedBus': {
        const nextValue = value as string;
        if (battery.associatedBus === nextValue) return false;
        battery.associatedBus = nextValue;
        return true;
      }
      case 'chemistry': {
        const nextValue = value as string;
        if (battery.chemistry === nextValue) return false;
        battery.chemistry = nextValue;
        return true;
      }
      case 'voltage': {
        const nextValue = this.toNumber(value);
        if (Object.is(battery.voltage, nextValue) && Object.is(battery.voltageState ?? null, state ?? null)) return false;
        battery.voltage = nextValue;
        battery.voltageState = state;
        return true;
      }
      case 'current': {
        const nextValue = this.toNumber(value);
        const stateChanged = !Object.is(battery.currentState ?? null, state ?? null);
        if (Object.is(battery.current, nextValue) && !stateChanged) return false;
        battery.current = nextValue;
        battery.currentState = state;
        return true;
      }
      case 'temperature': {
        const nextValue = this.toNumber(value);
        if (Object.is(battery.temperature, nextValue) && Object.is(battery.temperatureState ?? null, state ?? null)) return false;
        battery.temperature = nextValue;
        battery.temperatureState = state;
        return true;
      }
      case 'capacity.nominal': {
        const nextValue = this.toNumber(value);
        if (Object.is(battery.capacityNominal, nextValue)) return false;
        battery.capacityNominal = nextValue;
        return true;
      }
      case 'capacity.actual': {
        const nextValue = this.toNumber(value);
        if (Object.is(battery.capacityActual, nextValue)) return false;
        battery.capacityActual = nextValue;
        return true;
      }
      case 'capacity.remaining': {
        const nextValue = this.toNumber(value);
        if (Object.is(battery.capacityRemaining, nextValue)) return false;
        battery.capacityRemaining = nextValue;
        return true;
      }
      case 'capacity.stateOfCharge': {
        const nextValue = this.toNumber(value);
        const stateChanged = !Object.is(battery.stateOfChargeState ?? null, state ?? null);
        if (Object.is(battery.stateOfCharge, nextValue) && !stateChanged) return false;
        battery.stateOfCharge = nextValue;
        battery.stateOfChargeState = state;
        return true;
      }
      case 'capacity.timeRemaining': {
        const nextValue = this.toNumber(value);
        if (Object.is(battery.timeRemaining, nextValue)) return false;
        battery.timeRemaining = nextValue;
        return true;
      }
      default:
        return false;
    }
  }

  private buildBankSummary(bank: BmsBankConfig, map: Record<string, BmsBatterySnapshot>): BmsBankSummary {
    const items = bank.batteryIds.map(id => map[id]).filter((item): item is BmsBatterySnapshot => !!item);
    const connectionMode = this.normalizeConnectionMode(bank.connectionMode);
    const totalCurrent = this.calculateBankCurrent(items, connectionMode);
    const totalPower = this.sumNumbers(items.map(item => item.power));
    const remainingCapacity = this.sumNumbers(items.map(item => item.capacityRemaining));
    const avgSoc = this.calculateBankSoc(items);
    const timeRemaining = this.calculateBankTimeRemaining(items, connectionMode);

    // A bank's reading takes the most severe state of its member batteries' same reading.
    const worst = (pick: (b: BmsBatterySnapshot) => TState | null | undefined) => mostSevereState(items.map(pick));
    // A member's voltage or temperature alarm must still show on its bank's row: the temperature is
    // the member with the most severe state (else the first with a value); a voltage is only shown
    // while a member is in a zone, since series banks have no single member voltage.
    const pickMember = (value: (b: BmsBatterySnapshot) => unknown, state: (b: BmsBatterySnapshot) => TState | null | undefined) => {
      const withValue = items.filter(b => value(b) != null);
      const worstState = mostSevereState(withValue.map(state));
      return { member: withValue.find(b => state(b) === worstState) ?? withValue[0], inZone: worstState != null };
    };
    const volts = pickMember(b => b.voltage, b => b.voltageState);
    const tempMember = pickMember(b => b.temperature, b => b.temperatureState).member;

    return {
      id: bank.id,
      name: bank.name,
      batteryIds: bank.batteryIds,
      totalCurrent,
      totalPower,
      remainingCapacity,
      avgSoc,
      timeRemaining,
      voltage: volts.inZone ? volts.member?.voltage ?? null : null,
      temperature: tempMember?.temperature ?? null,
      states: {
        soc: worst(b => b.stateOfChargeState),
        volts: worst(b => b.voltageState),
        amps: worst(b => b.currentState),
        temperature: worst(b => b.temperatureState)
      }
    };
  }

  private calculateBankSoc(items: BmsBatterySnapshot[]): number | null {
    const remainingTotal = this.sumNumbers(items.map(item => item.capacityRemaining));
    const actualTotal = this.sumNumbers(items.map(item => item.capacityActual));
    if (remainingTotal != null && actualTotal != null && actualTotal > 0) {
      return Math.max(0, Math.min(1, remainingTotal / actualTotal));
    }

    const nominalTotal = this.sumNumbers(items.map(item => item.capacityNominal));
    if (remainingTotal != null && nominalTotal != null && nominalTotal > 0) {
      return Math.max(0, Math.min(1, remainingTotal / nominalTotal));
    }

    return this.averageNumbers(items.map(item => item.stateOfCharge));
  }

  private calculateBankCurrent(items: BmsBatterySnapshot[], mode: BmsBankConnectionMode): number | null {
    const values = items.map(item => item.current);
    if (mode === 'series') {
      return this.averageNumbers(values);
    }
    return this.sumNumbers(values);
  }

  private calculateBankTimeRemaining(items: BmsBatterySnapshot[], mode: BmsBankConnectionMode): number | null {
    const values = items.map(item => item.timeRemaining);
    if (mode === 'series') {
      return this.minNumber(values);
    }
    return this.averageNumbers(values);
  }

  private toModernItem(reading: BatteryReading): ModernBatteryItem {
    const { id, name, isBank, soc, current, voltage, power, temperature, timeRemaining, states, remainingCapacity } = reading;
    const theme = this.theme();
    const ignoreZones = this.ignoreZones();
    const colors = this.colors();
    const widgetColor = colors.color;
    // Each reading (and the SoC bar / ring) takes its zone colour while in a zone, as in KIP.
    const zoneColor = (state: TState | null | undefined, base: string) => resolveZoneAwareColor(state, base, theme, ignoreZones);
    const socColor = zoneColor(states.soc, widgetColor);
    const voltsColor = zoneColor(states.volts, widgetColor);
    const ampsColor = zoneColor(states.amps, widgetColor);
    const charging = current != null && current > 0.2;
    const discharging = current != null && current < -0.2;
    const stateText = current == null ? '' : charging ? 'Charging' : discharging ? 'Discharging' : 'Idle';
    // Status in the widget colour (dim when not charging).
    const stateColor = charging ? widgetColor : 'var(--kip-contrast-dim-color)';
    // Volts and amps are shown large on their own line; the rest goes in the small details line.
    const voltsText = voltage != null ? voltage.toFixed(1) : '';
    const ampsText = current != null ? `${current > 0 ? '+' : ''}${current.toFixed(1)}` : '';
    const details = [
      power != null ? `${power.toFixed(0)} W` : '',
      formatTemperature(this.units, temperature == null ? null : this.units.convertToUnit(this.units.getDefaults().Temperature, temperature), 1),
      this.formatEnergy(remainingCapacity),
    ].filter(Boolean).join(' · ');
    const pct = soc == null ? null : Math.round(soc * 100);
    return {
      id, name, isBank, stateText, stateColor, socColor, voltsText, ampsText, details,
      socUnitColor: unitColor(socColor, colors, theme),
      voltsColor, voltsUnitColor: unitColor(voltsColor, colors, theme),
      ampsColor, ampsUnitColor: unitColor(ampsColor, colors, theme),
      detailsColor: zoneColor(states.temperature, 'var(--kip-contrast-dim-color)'),
      socValue: pct == null ? '--' : `${pct}`,
      // Segment i is lit from (i + 1) * 10 - 5 %: 75-84 % lights 8 of 10.
      litSegments: pct == null ? 0 : Math.max(0, Math.min(10, Math.floor((pct + 5) / 10))),
      ringDash: pct == null ? '0 1000' : `${(pct / 100) * 2 * Math.PI * 42} 1000`,
      timeText: formatHoursMinutes(timeRemaining, charging),
    };
  }

  private resolveBatteryTitleText(battery: Pick<BmsBatterySnapshot, 'id' | 'name'>): string {
    return battery.name || `Battery ${battery.id}`;
  }

  /** Remaining capacity in kWh (Signal K sends joules), as KIP showed it. */
  private formatEnergy(value: number | null): string {
    if (value == null || !Number.isFinite(value) || value <= 0) return '';
    const kwh = this.units.convertToUnit('kWh', value);
    return kwh == null ? '' : `${kwh.toFixed(1)} kWh`;
  }

  private sumNumbers(values: (number | null | undefined)[]): number | null {
    const filtered = values.filter((value): value is number => typeof value === 'number');
    if (!filtered.length) return null;
    return filtered.reduce((acc, value) => acc + value, 0);
  }

  private averageNumbers(values: (number | null | undefined)[]): number | null {
    const filtered = values.filter((value): value is number => typeof value === 'number');
    if (!filtered.length) return null;
    return filtered.reduce((acc, value) => acc + value, 0) / filtered.length;
  }

  private minNumber(values: (number | null | undefined)[]): number | null {
    const filtered = values.filter((value): value is number => typeof value === 'number');
    if (!filtered.length) return null;
    return Math.min(...filtered);
  }

  private toNumber(value: unknown): number | null {
    if (value == null) return null;
    if (typeof value !== 'number') return null;
    return value;
  }

}

/** Readings of one battery or bank, as toModernItem turns them into a row / ring. */
interface BatteryReading {
  id: string;
  name: string;
  isBank: boolean;
  soc: number | null;
  current: number | null;
  voltage: number | null;
  power: number | null;
  /** In kelvin, as Signal K sends it. */
  temperature: number | null;
  timeRemaining: number | null;
  states: BmsReadingStates;
  remainingCapacity: number | null;
}

/** View model for the rows / rings layouts. */
interface ModernBatteryItem {
  id: string;
  name: string;
  isBank: boolean;
  socValue: string;
  socColor: string;
  /** Lit segments of the 10-segment charge bar, 0-10. */
  litSegments: number;
  ringDash: string;
  socUnitColor: string;
  stateText: string;
  stateColor: string;
  /** Voltage and signed current, without units ('' when not reported), in their zone-aware colours. */
  voltsText: string;
  voltsColor: string;
  voltsUnitColor: string;
  ampsText: string;
  ampsColor: string;
  ampsUnitColor: string;
  /** Power and temperature; in the temperature's zone colour while it is in a zone. */
  details: string;
  detailsColor: string;
  timeText: string;
}

/** Steps of the 10-segment charge bar. */
const SEGMENT_STEPS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

/** '5 h 12 m left' / '1 h 05 m to full' from seconds; empty when unknown. */
function formatHoursMinutes(seconds: number | null, charging: boolean): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return '';
  // Round the total minutes first, so 59.98 min reads 1 h 00 m, never 0 h 60 m.
  const total = Math.round(seconds / 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${h} h ${String(m).padStart(2, '0')} m ${charging ? 'to full' : 'left'}`;
}
