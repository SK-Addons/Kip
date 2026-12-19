import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { WidgetStreamsDirective } from '../../core/directives/widget-streams.directive';
import type { IPathUpdate } from '../../core/services/data.service';
import { UnitsService } from '../../core/services/units.service';
import { InverterLayout, IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import { States, TState } from '../../core/interfaces/signalk-interfaces';
import { resolveZoneAwareColor } from '../../core/utils/themeColors.utils';
import { mostSevereState } from '../../core/utils/zone-state.util';
import { WidgetLayoutComponent } from '../../widget-kit/layout/widget-layout/widget-layout.component';
import type { ITheme } from '../../core/services/app-service';
import { controlColors } from '../../widget-kit/controls/control-colors';
import { chargeStageStep } from '../../widget-kit/devices/charge-stage';
import { autoScale, clamp01, formatNumber, formatPower, formatTemperature, positiveOrNull, ratingOf, titleCase } from '../../widget-kit/devices/electrical-format';
import { ElectricalMeta, ValueAliases } from '../../widget-kit/devices/electrical-meta';
import { PathMetaStore } from '../../widget-kit/devices/path-meta-store';
import { DEVICE_PATHS_KEY, deviceDiscoveryPath, isDeviceShown } from '../../widget-kit/devices/device-discovery';
import type { InverterPvView, InverterShoreView, InverterSnapshot, InverterView } from './widget-inverter.types';

/** A battery reading from the charger half of an inverter/charger. */
interface ChargerReading { id: string; key: string; value: unknown }

/**
 * Inverters and inverter/chargers (Signal K `electrical.inverters.<id>`): battery DC in, AC power
 * out, output current against the inverter's rating (its display range in Signal K), the shore
 * input when there is one, temperature and mode. Flow (battery -> power -> AC out) or rows.
 */
@Component({
  selector: 'widget-inverter',
  templateUrl: './widget-inverter.component.html',
  styleUrl: './widget-inverter.component.scss',
  imports: [NgTemplateOutlet, WidgetLayoutComponent]
})
export class WidgetInverterComponent {
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  private static readonly ROOT_PATTERN = 'self.electrical.inverters.*';
  /** Inverter/chargers (Victron Multis) publish their battery side under the charger with the same id. */
  private static readonly CHARGER_PATTERN = 'self.electrical.chargers.*';
  /** Config path key of the charger tree. */
  private static readonly CHARGERS_KEY = 'chargers';
  /** AC-coupled PV inverters (Victron publishes them as electrical.pvinverter.<id>): config path key -> pattern. */
  private static readonly PV_PATTERNS: Readonly<Record<string, string>> = {
    pvInverter: 'self.electrical.pvinverter.*',
    pvInverters: 'self.electrical.pvinverters.*'
  };

  public static readonly DEFAULT_CONFIG: IWidgetSvcConfig = {
    color: 'blue',
    ignoreZones: false,
    inverterLayout: 'flow',
    inverterRatedPowerW: null,
    inverterShowAcPv: false,
    inverterPvRatedPowerW: null,
    // The Paths tab's picker lists only this boat's paths.
    filterSelfPaths: true,
    paths: {
      [DEVICE_PATHS_KEY]: deviceDiscoveryPath(WidgetInverterComponent.ROOT_PATTERN, 'Inverters'),
      [WidgetInverterComponent.CHARGERS_KEY]: deviceDiscoveryPath(WidgetInverterComponent.CHARGER_PATTERN, 'Inverter/charger battery side'),
      pvInverter: deviceDiscoveryPath(WidgetInverterComponent.PV_PATTERNS['pvInverter'], 'AC PV inverters'),
      pvInverters: deviceDiscoveryPath(WidgetInverterComponent.PV_PATTERNS['pvInverters'], 'AC PV inverters (plural root)'),
      // Optional. Empty: find AC-coupled PV automatically (electrical.pvinverter(s).*). Set: use this path.
      acPvPower: {
        description: 'AC PV Power (optional; empty finds the PV inverter automatically)',
        path: '',
        source: 'default',
        pathType: 'number',
        isPathConfigurable: true,
        pathRequired: false,
        convertUnitTo: 'W',
        showPathSkUnitsFilter: true,
        pathSkUnitsFilter: 'W',
        showConvertUnitTo: false,
        sampleTime: 1000
      }
    },
    inverter: {
      trackedDevices: [],
      optionsById: {}
    }
  };

  /** AC PV power of a PV inverter: its total, or one line's. */
  private static readonly PV_POWER_PATH = /^self\.electrical\.pvinverters?\.([^.]+)\.(?:(l[123])\.)?power$/;
  /** Below this the output counts as off. */
  private static readonly OFF_VOLTS = 50;
  /** Reverse flow smaller than this is treated as no flow, so the arrow does not flicker around zero. */
  private static readonly FEED_IN_W = 20;
  private static readonly FEED_IN_A = 0.2;
  /** Without PV data, reverse output must be this large to count as feeding in: inverter/chargers
   *  read a few tens of watts either side of zero at idle. */
  private static readonly FEED_IN_NO_PV_W = 100;
  /** AC PV below this counts as not producing. */
  private static readonly PV_PRODUCING_W = 20;

  private readonly runtime = inject(WidgetRuntimeDirective);
  private readonly streams = inject(WidgetStreamsDirective);
  private readonly units = inject(UnitsService);
  /** Signal K metadata of the inverter, PV and AC PV paths, as their updates deliver it. */
  private readonly pathMeta = new PathMetaStore();
  private readonly meta = new ElectricalMeta(this.pathMeta.get, this.units);

  /** Every inverter id seen under electrical.inverters (discoveredIds, as a set). */
  private readonly inverterIds = new Set<string>();
  /** Latest charger readings for ids not (yet) seen as inverters: plain chargers, or an inverter/charger not discovered yet. */
  private readonly parkedChargerUpdates = new Map<string, ChargerReading>();
  /**
   * Latest update of each PV inverter path, kept while AC PV is hidden too: the PV trees are observed
   * once (there is no unobserve), so switching AC PV back on repaints from here.
   */
  private readonly latestPvUpdates = new Map<string, IPathUpdate>();
  /** Highest output current seen per inverter: the bar's scale when Signal K sets no rating. It never shrinks. */
  private readonly maxCurrentSeen = new Map<string, number>();
  /** Highest AC PV power seen: its bar's scale without a rating. It never shrinks. */
  private maxPvSeen = 0;
  /** Bumped when Signal K metadata changes on an output or on the AC PV power: recomputes the views. */
  private readonly metaRevision = signal(0);

  protected readonly discoveredIds = signal<string[]>([]);
  protected readonly trackedIds = signal<string[]>([]);
  protected readonly inverters = signal<Record<string, InverterSnapshot>>({});
  /** AC-coupled PV found automatically: per PV inverter id, its total and per-line power, in W. */
  protected readonly pvPower = signal<Record<string, { total?: number | null; lines?: Record<string, number | null> }>>({});
  /** AC-coupled PV from the path set in the widget options, in W. */
  protected readonly pvManual = signal<number | null>(null);
  protected readonly showAcPv = computed(() => this.runtime.options()?.inverterShowAcPv === true);
  private readonly pvManualPath = computed(() => {
    const paths = this.runtime.options()?.paths;
    const path = paths && !Array.isArray(paths) ? (paths as Record<string, { path?: unknown } | undefined>)['acPvPower']?.path : undefined;
    return typeof path === 'string' && path.trim() ? path.trim() : null;
  });
  /** Power path(s) of each PV inverter found, for their display ranges: the total, else per line. */
  private readonly pvPaths = new Map<string, { total?: string; lines: Record<string, string> }>();

  protected readonly visibleIds = computed(() => {
    const tracked = this.trackedIds();
    return tracked.length ? tracked : this.discoveredIds();
  });
  protected readonly layout = computed<InverterLayout>(() => this.runtime.options()?.inverterLayout === 'rows' ? 'rows' : 'flow');
  protected readonly ignoreZones = computed(() => this.runtime.options()?.ignoreZones ?? false);
  /** Name of the widget's colour. */
  protected readonly colorRole = computed(() => this.runtime.options()?.color ?? 'blue');
  /** Widget colour (readings, bars) and its dim tone (units), from the KIP palette. */
  protected readonly colors = computed(() => controlColors(this.colorRole(), this.theme()));

  protected readonly views = computed<InverterView[]>(() => {
    this.metaRevision();
    const theme = this.theme();
    const map = this.inverters();
    // AC PV can't be tied to a given inverter (neither the PV inverters found nor the path set in the
    // options name one), so it shows once, on the first inverter, and only feeds that inverter's
    // feed-in check. With a single inverter this is the system total, as before.
    const pvW = this.totalPvPower();
    return this.visibleIds()
      .map(id => map[id])
      .filter((s): s is InverterSnapshot => !!s && WidgetInverterComponent.hasReadings(s))
      .map((s, index) => this.buildView(s, theme, index === 0 ? pvW : null));
  });
  protected readonly hasInverters = computed(() => this.views().length > 0);

  constructor() {
    effect(() => {
      const cfg = this.runtime.options();
      if (!cfg) return;
      untracked(() => this.trackedIds.set(this.normalizeTracked(cfg)));
    });

    effect(() => {
      if (!this.runtime.options()) return;
      untracked(() => this.observeDevices());
    });

    // AC PV found automatically is shown only while switched on: turning it on paints the PV paths
    // received so far, turning it off drops them.
    effect(onCleanup => {
      if (!this.showAcPv()) return;
      untracked(() => {
        for (const [path, update] of this.latestPvUpdates) this.applyPvPathUpdate(path, update);
      });
      onCleanup(() => {
        this.pvPaths.clear();
        this.pvPower.set({});
      });
    });

    // Set by hand: the AC PV power path in the widget options (any path, in W). Observed again whenever
    // the path changes: the streams helper drops the registration while the path is empty.
    effect(() => {
      const path = this.pvManualPath();
      untracked(() => {
        this.pvManual.set(null);
        if (!path) return;
        this.streams.observe('acPvPower', (update, updatePath) => {
          // Its display range can arrive or change after the value.
          if (updatePath && this.pathMeta.record(updatePath, update.meta)) this.metaChanged();
          const value = update?.data?.value;
          this.pvManual.set(typeof value === 'number' && Number.isFinite(value) ? value : null);
        });
      });
    });
  }

  private metaChanged(): void {
    this.metaRevision.update(v => v + 1);
  }

  private normalizeTracked(cfg: IWidgetSvcConfig): string[] {
    const devices = cfg.inverter?.trackedDevices;
    if (!Array.isArray(devices)) return [];
    const ids = devices
      .map(d => (d && typeof d.id === 'string' ? d.id.trim() : ''))
      .filter(id => id.length > 0);
    return [...new Set(ids)];
  }

  // ---- Data -------------------------------------------------------------------

  public static parsePath(path: string): { id: string; key: string } | null {
    const match = /^self\.electrical\.inverters\.([^.]+)\.(.+)$/.exec(path);
    return match ? { id: match[1], key: match[2] } : null;
  }

  /** An inverter shows once it reports something to draw: DC, AC out or AC in. */
  public static hasReadings(s: InverterSnapshot): boolean {
    return s.dcVoltage != null || s.acOutVoltage != null || s.acOutCurrent != null || s.acOutPower != null || s.acInVoltage != null;
  }

  /**
   * Observes the inverter, charger and PV inverter trees. The directive delivers the known paths at
   * once, then each path's latest update once per sample. Observing again (config change) keeps the subscriptions.
   */
  private observeDevices(): void {
    this.streams.observe(DEVICE_PATHS_KEY, (update, path) => this.onInverterUpdate(path, update));
    this.streams.observe(WidgetInverterComponent.CHARGERS_KEY, (update, path) => this.onChargerUpdate(path, update));
    for (const key of Object.keys(WidgetInverterComponent.PV_PATTERNS)) {
      this.streams.observe(key, (update, path) => this.onPvUpdate(path, update));
    }
  }

  /**
   * One inverter path update: its metadata (name, ratings, zones on an output) and its value. Returns
   * whether the widget uses the path: a reading, of an inverter it shows.
   */
  private onInverterUpdate(path: string, update: IPathUpdate): boolean {
    const match = WidgetInverterComponent.parsePath(path);
    if (!match) return false;
    // The name, the ratings and the zones set in Signal K on an output can arrive or change after the values.
    const field = INVERTER_FIELDS.fieldOf(match.key);
    if (this.pathMeta.record(path, update.meta) && field && PATH_FIELDS[field] && this.inverters()[match.id]) this.metaChanged();
    const { id, key } = match;
    const parked = this.discoverInverter(id);
    this.updateInverter(id, draft => {
      let changed = false;
      for (const reading of parked) changed = WidgetInverterComponent.applyChargerValue(draft, reading.key, reading.value) || changed;
      return WidgetInverterComponent.applyValue(draft, key, update.data?.value ?? null, update.state ?? null, path) || changed;
    });
    return !!field && !DESCRIPTIVE_FIELDS.has(field) && isDeviceShown(this.trackedIds(), id);
  }

  /** Adds an inverter id seen for the first time; returns the charger readings parked until it showed up. */
  private discoverInverter(id: string): ChargerReading[] {
    if (this.inverterIds.has(id)) return [];
    this.inverterIds.add(id);
    this.discoveredIds.set([...this.inverterIds].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })));
    const parked: ChargerReading[] = [];
    for (const [key, reading] of this.parkedChargerUpdates) {
      if (reading.id !== id) continue;
      parked.push(reading);
      this.parkedChargerUpdates.delete(key);
    }
    return parked;
  }

  /**
   * Battery readings from the charger half of an inverter/charger; never adds an inverter of its own.
   * Readings of chargers that are not inverters are parked, so plain chargers don't rebuild the view.
   * Returns whether the widget uses the path: a battery reading of an inverter it shows (parked ones are not).
   */
  private onChargerUpdate(path: string, update: IPathUpdate): boolean {
    const match = /^self\.electrical\.chargers\.([^.]+)\.(voltage|current|power|capacity\.stateOfCharge)$/.exec(path);
    if (!match) return false;
    const [, id, key] = match;
    const value = update.data?.value ?? null;
    if (!this.inverterIds.has(id)) {
      this.parkedChargerUpdates.set(`${id}::${key}`, { id, key, value });
      return false;
    }
    this.updateInverter(id, draft => WidgetInverterComponent.applyChargerValue(draft, key, value));
    return isDeviceShown(this.trackedIds(), id);
  }

  /** Applies readings to a copy of the inverter's snapshot; the map stays the same object when nothing changed. */
  private updateInverter(id: string, apply: (draft: InverterSnapshot) => boolean): void {
    this.inverters.update(current => {
      const prev = current[id];
      const draft: InverterSnapshot = prev ? { ...prev, readings: { ...prev.readings } } : { id, readings: {} };
      return apply(draft) ? { ...current, [id]: draft } : current;
    });
  }

  /**
   * A PV inverter power update: kept for when AC PV is switched on, applied while it is on. Returns
   * whether the widget uses the path: a PV power while AC PV is shown.
   */
  private onPvUpdate(path: string, update: IPathUpdate): boolean {
    const match = WidgetInverterComponent.PV_POWER_PATH.exec(path);
    if (!match) return false;
    this.latestPvUpdates.set(path, update);
    const shown = this.showAcPv();
    if (shown) this.applyPvPathUpdate(path, update, match);
    return shown;
  }

  /**
   * AC PV power per PV inverter: a total `power`, or `l1/l2/l3.power` per line (three-phase). The PV
   * state stays the same object when the value did not change.
   */
  private applyPvPathUpdate(path: string, update: IPathUpdate, match = WidgetInverterComponent.PV_POWER_PATH.exec(path)): void {
    if (!match) return;
    // Its display range can arrive or change after the value.
    if (this.pathMeta.record(path, update.meta)) this.metaChanged();
    const [, id, line] = match;
    const known = this.pvPaths.get(id) ?? { lines: {} };
    if (line) known.lines[line] = path; else known.total = path;
    this.pvPaths.set(id, known);

    const value = update.data?.value;
    const watts = typeof value === 'number' && Number.isFinite(value) ? value : null;
    this.pvPower.update(current => {
      const prev = current[id] ?? {};
      if (Object.is(line ? prev.lines?.[line] : prev.total, watts)) return current;
      return { ...current, [id]: line ? { ...prev, lines: { ...prev.lines, [line]: watts } } : { ...prev, total: watts } };
    });
  }

  /** Applies one Signal K value; false when nothing changed or the key is not used. */
  public static applyValue(s: InverterSnapshot, key: string, value: unknown, state: TState | null, path = ''): boolean {
    const field = INVERTER_FIELDS.fieldOf(key);
    if (!field) return false;
    const stateField = STATE_FIELDS[field];
    const next = field === 'name' || field === 'mode' ? (typeof value === 'string' && value.trim() ? value.trim() : null)
      : field === 'acInAvailable' || field === 'acInIgnored' ? (typeof value === 'boolean' ? value : typeof value === 'number' ? value !== 0 : null)
      : (typeof value === 'number' && Number.isFinite(value) ? value : null);
    if (!INVERTER_FIELDS.store(s.readings, key, { value: next, state: stateField ? state ?? null : null, path })) return false;

    // The field reads from its preferred key with a value (acout.* before ac.*, and so on).
    const reading = INVERTER_FIELDS.resolve(s.readings, field);
    const record = s as unknown as Record<string, unknown>;
    record[field] = reading?.value ?? null;
    if (stateField) record[stateField] = reading?.state ?? null;
    const pathField = PATH_FIELDS[field];
    if (pathField) record[pathField] = reading?.path || undefined;
    return true;
  }

  /** Applies a battery reading from `electrical.chargers.<id>`; false when nothing changed. */
  public static applyChargerValue(s: InverterSnapshot, key: string, value: unknown): boolean {
    const field = ({ voltage: 'chgVoltage', current: 'chgCurrent', power: 'chgPower', 'capacity.stateOfCharge': 'soc' } as const)[key as 'voltage'];
    if (!field) return false;
    const num = typeof value === 'number' && Number.isFinite(value) ? value : null;
    if (Object.is(s[field], num)) return false;
    s[field] = num;
    return true;
  }

  // ---- Display model ------------------------------------------------------------

  /** `pvW` is the AC PV shown on this inverter, or null. */
  private buildView(s: InverterSnapshot, theme: ITheme | null, pvW: number | null): InverterView {
    const ignoreZones = this.ignoreZones();
    const colors = this.colors();
    const color = colors.color;
    const mode = (s.mode ?? '').toLowerCase();
    const off = /^(off|standby)/.test(mode)
      || (s.acOutVoltage != null && s.acOutVoltage < WidgetInverterComponent.OFF_VOLTS);

    // Readings take their zone colour while in a zone, as in KIP: the power with the output's most
    // severe state, the battery and temperature with their own.
    const zone = (state: TState | null | undefined, base: string) => resolveZoneAwareColor(state, base, theme, ignoreZones);
    const outputState = mostSevereState([s.acOutVoltageState, s.acOutCurrentState, s.acOutPowerState, s.modeState]);

    // Readings keep their sign: negative output means power flowing back in from the AC output, for
    // example AC-coupled PV behind an inverter/charger. Bars only fill for positive load.
    const current = s.acOutCurrent ?? null;
    const power = s.acOutPower ?? (s.acOutVoltage != null && current != null ? s.acOutVoltage * current : null);
    // Feeding in: power coming back from the AC output (AC-coupled PV). Clearly negative output always
    // counts. A smaller reverse reading counts only while the PV inverter shows it is producing, so the
    // few tens of watts either side of zero an inverter/charger reads at idle don't flip the arrow.
    // PV data can confirm feed-in but never hide it (a PV meter may not be reporting correctly).
    const pvProducing = pvW != null && pvW > WidgetInverterComponent.PV_PRODUCING_W;
    const feedingIn = power != null
      ? power < -WidgetInverterComponent.FEED_IN_NO_PV_W || (pvProducing && power < -WidgetInverterComponent.FEED_IN_W)
      : current != null && current < -WidgetInverterComponent.FEED_IN_A;

    // Output load. With a rating in W (a display range on the output power in Signal K, else set in the
    // widget): power against it. Otherwise: current against the display range on the output current in
    // Signal K (with its zones as bands), else the highest current seen.
    const ratedW = ratingOf(this.meta.scaleUpper(s.acOutPowerPath), this.runtime.options()?.inverterRatedPowerW);
    let fraction = 0;
    let loadText = '';
    let bands: InverterView['bands'] = [];
    if (ratedW != null) {
      fraction = off || power == null ? 0 : clamp01(power / ratedW);
      // The bar's reading is load, so like the bar it never goes below zero (and reads 0 while off);
      // the power figure keeps its sign.
      const load = power == null ? '--' : formatNumber(off ? 0 : Math.max(0, power), 0);
      loadText = `${load} / ${formatNumber(ratedW, 0)} W`;
    } else if (current != null) {
      const range = this.currentRange(s);
      fraction = off ? 0 : clamp01(current / range.max);
      loadText = `${formatNumber(off ? 0 : Math.max(0, current), 1)}${range.fromSignalK ? ` / ${formatNumber(range.max, range.max < 10 ? 1 : 0)}` : ''} A`;
      bands = this.meta.zoneBands(s.acOutCurrentPath, range.max, theme, ignoreZones);
    }
    const [powerText, powerUnit] = off ? ['0', 'W'] : formatPower(power);
    // Battery: dc.* when the inverter publishes it, else the charger half of the same unit.
    const batteryV = s.dcVoltage ?? s.chgVoltage ?? null;
    const batteryA = s.dcCurrent ?? s.chgCurrent ?? null;
    const dcPower = batteryV != null && batteryA != null ? Math.abs(batteryV * batteryA) : s.chgPower != null ? Math.abs(s.chgPower) : null;
    const modeLabel = titleCase(s.mode ?? '');
    const offColor = 'var(--kip-contrast-dim-color)';
    const valueColor = off ? offColor : zone(outputState, color);
    const temperature = s.temperature == null ? null : this.units.convertToUnit(this.units.getDefaults().Temperature, s.temperature);

    return {
      id: s.id,
      name: this.meta.deviceName(s.acOutCurrentPath, s.name, s.id),
      off,
      powerText,
      powerUnit,
      dcMain: batteryV != null ? `${formatNumber(batteryV, 1)} V` : '--',
      dcParts: [s.soc != null ? `${Math.round(s.soc * 100)}%` : '', batteryA != null ? `${formatNumber(batteryA, 1)} A` : '',
        dcPower != null ? formatPower(dcPower).join(' ') : ''].filter(Boolean),
      charging: batteryA != null && batteryA > 0.2,
      feedingIn,
      acMain: s.acOutVoltage != null ? `${formatNumber(s.acOutVoltage, 0)} V` : '--',
      acSub: s.acOutFrequency != null ? `${formatNumber(s.acOutFrequency, 1)} Hz` : '',
      loadText,
      fraction,
      barColor: zone(s.acOutCurrentState, color),
      bands,
      shore: this.shoreView(s, theme, ignoreZones, color),
      pv: this.pvView(pvW),
      temperatureText: formatTemperature(this.units, temperature, 0),
      temperatureColor: zone(s.temperatureState, offColor),
      dcColor: zone(mostSevereState([s.dcVoltageState, s.dcCurrentState]), 'var(--kip-contrast-color)'),
      valueColor,
      stateText: modeLabel || (off ? 'Off' : ''),
      stateColor: modeLabel ? this.modeColor(mode, theme, color) : offColor,
    };
  }

  /** Mode chip colour: faults in the alarm colour (as the charger's), charging in green, everything else muted. */
  private modeColor(mode: string, theme: ITheme | null, color: string): string {
    if (!theme) return '';
    if (/fault|error|alarm|overload/.test(mode)) return resolveZoneAwareColor(States.Alarm, color, theme, false);
    if (chargeStageStep(mode) >= 0 || /charg/i.test(mode)) return theme.green;
    return 'var(--kip-contrast-dim-color)';
  }

  /**
   * The shore input as a bar: its current against the shore current limit set on the inverter/charger
   * (else the highest current seen), or greyed out with "Not connected". Null when the unit has no input.
   */
  private shoreView(s: InverterSnapshot, theme: ITheme | null, ignoreZones: boolean, color: string): InverterShoreView | null {
    if (s.acInVoltage == null && s.acInCurrent == null && s.acInAvailable == null) return null;
    // An input the inverter is set to ignore counts as not connected: the inverter runs from the battery.
    const connected = s.acInAvailable !== false && s.acInIgnored !== true
      && !(s.acInVoltage != null && s.acInVoltage < WidgetInverterComponent.OFF_VOLTS);
    if (!connected) return { connected, text: 'Not connected', fraction: 0, barColor: color };

    const current = s.acInCurrent ?? 0;
    const limit = positiveOrNull(s.acInCurrentLimit);
    const key = `${s.id}.in`;
    const seen = Math.max(this.maxCurrentSeen.get(key) ?? 0, current);
    this.maxCurrentSeen.set(key, seen);
    const max = limit ?? autoScale(seen, 5);
    return {
      connected,
      text: s.acInCurrent == null ? '--' : `${formatNumber(current, 1)}${limit != null ? ` / ${formatNumber(limit, limit < 10 ? 1 : 0)}` : ''} A`,
      fraction: clamp01(current / max),
      barColor: resolveZoneAwareColor(s.acInCurrentState, color, theme, ignoreZones),
    };
  }

  /**
   * AC-coupled PV power in W, or null when AC PV is switched off in the widget options or there is
   * none: the path set in the options, else every PV inverter found added up (each one's total, or
   * its lines added up when it only reports per line).
   */
  private totalPvPower(): number | null {
    if (!this.showAcPv()) return null;
    if (this.pvManualPath()) return this.pvManual();
    const values = Object.values(this.pvPower()).map(pv => {
      if (pv.total != null) return pv.total;
      const lines = Object.values(pv.lines ?? {}).filter((v): v is number => v != null);
      return lines.length ? lines.reduce((a, b) => a + b, 0) : null;
    }).filter((v): v is number => v != null);
    return values.length ? values.reduce((a, b) => a + b, 0) : null;
  }

  /**
   * AC PV as a bar against its rating: the display range set in Signal K on the PV power path(s), else
   * the AC PV rating set in the widget, else the highest output seen. Greyed out at 0 W.
   */
  private pvView(watts: number | null): InverterPvView | null {
    if (watts == null) return null;
    const rating = ratingOf(this.pvScaleW(), this.runtime.options()?.inverterPvRatedPowerW);
    this.maxPvSeen = Math.max(this.maxPvSeen, watts);
    const max = rating ?? autoScale(this.maxPvSeen, 100);
    return {
      producing: watts > WidgetInverterComponent.PV_PRODUCING_W,
      text: `${formatNumber(watts, 0)}${rating != null ? ` / ${formatNumber(rating, 0)}` : ''} W`,
      fraction: clamp01(watts / max),
    };
  }

  /**
   * The AC PV rating from Signal K: the display range on the PV power path set in the options, else on
   * each PV inverter found (its total power, else its lines added up), added up. Null when none is set.
   */
  private pvScaleW(): number | null {
    const manual = this.pvManualPath();
    if (manual) return this.meta.scaleUpper(manual);
    let sum = 0;
    let any = false;
    for (const known of this.pvPaths.values()) {
      const total = this.meta.scaleUpper(known.total);
      const lines = Object.values(known.lines).map(p => this.meta.scaleUpper(p)).filter((v): v is number => v != null);
      const upper = total ?? (lines.length ? lines.reduce((a, b) => a + b, 0) : null);
      if (upper != null) { sum += upper; any = true; }
    }
    return any ? sum : null;
  }

  /** The output current's scale: the inverter's rating as its display range in Signal K, else the highest current seen. */
  private currentRange(s: InverterSnapshot): { max: number; fromSignalK: boolean } {
    const upper = this.meta.scaleUpper(s.acOutCurrentPath);
    if (upper != null) return { max: upper, fromSignalK: true };
    const seen = Math.max(this.maxCurrentSeen.get(s.id) ?? 0, s.acOutCurrent ?? 0);
    this.maxCurrentSeen.set(s.id, seen);
    return { max: autoScale(seen, 5), fromSignalK: false };
  }
}

type InverterField = 'name' | 'mode' | 'dcVoltage' | 'dcCurrent' | 'acOutVoltage' | 'acOutCurrent' | 'acOutFrequency' | 'acOutPower'
  | 'acInVoltage' | 'acInCurrent' | 'acInCurrentLimit' | 'acInAvailable' | 'acInIgnored' | 'temperature';

/**
 * Signal K keys under `electrical.inverters.<id>` for each snapshot field, preferred first. Devices
 * that publish only `ac.*` report their output there, so `ac.*` is read only where `acout.*` has no value.
 */
const INVERTER_FIELDS = new ValueAliases<InverterField>({
  name: ['name'],
  mode: ['inverterMode', 'mode'],
  dcVoltage: ['dc.voltage'],
  dcCurrent: ['dc.current'],
  acOutVoltage: ['acout.voltage', 'ac.voltage'],
  acOutCurrent: ['acout.current', 'ac.current'],
  acOutFrequency: ['acout.frequency', 'ac.frequency'],
  acOutPower: ['acout.power', 'ac.power'],
  acInVoltage: ['acin.voltage'],
  acInCurrent: ['acin.current'],
  acInCurrentLimit: ['acin.1.currentLimit', 'acin.currentLimit'],
  acInAvailable: ['acState.acIn1Available'],
  acInIgnored: ['acState.ignoreAcIn1.state'],
  temperature: ['temperature'],
});

/** The zone state kept beside a field. */
/** Descriptive fields and settings, often sent once or rarely: applied, but their staleness does not count. */
const DESCRIPTIVE_FIELDS: ReadonlySet<InverterField> = new Set<InverterField>(['name', 'acInCurrentLimit']);

const STATE_FIELDS: Partial<Record<InverterField, keyof InverterSnapshot>> = {
  mode: 'modeState', dcVoltage: 'dcVoltageState', dcCurrent: 'dcCurrentState', acOutVoltage: 'acOutVoltageState',
  acOutCurrent: 'acOutCurrentState', acOutPower: 'acOutPowerState', acInCurrent: 'acInCurrentState', temperature: 'temperatureState',
};

/** The full path kept beside a field, for its display range, zones and display name. */
const PATH_FIELDS: Partial<Record<InverterField, keyof InverterSnapshot>> = {
  acOutCurrent: 'acOutCurrentPath', acOutPower: 'acOutPowerPath',
};
