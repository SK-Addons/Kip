import { Component, DestroyRef, OnDestroy, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { WidgetStreamsDirective } from '../../core/directives/widget-streams.directive';
import { DataService, IPathUpdateWithPath } from '../../core/services/data.service';
import { UnitsService } from '../../core/services/units.service';
import { InverterLayout, IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import { ISkZone, TState } from '../../core/interfaces/signalk-interfaces';
import { dimColor, getColors, resolveZoneAwareColor } from '../../core/utils/themeColors.utils';
import { mostSevereState } from '../../core/utils/zone-state.util';
import { getHighlights } from '../../core/utils/zones-highlight.utils';
import { WidgetTitleComponent } from '../../core/components/widget-title/widget-title.component';
import type { ITheme } from '../../core/services/app-service';
import type { InverterBand, InverterPvView, InverterShoreView, InverterSnapshot, InverterView } from './widget-inverter.types';

/**
 * Inverters and inverter/chargers (Signal K `electrical.inverters.<id>`): battery DC in, AC power
 * out, output current against the inverter's rating (its display range in Signal K), the shore
 * input when there is one, temperature and mode. Flow (battery -> power -> AC out) or rows.
 */
@Component({
  selector: 'widget-inverter',
  templateUrl: './widget-inverter.component.html',
  styleUrl: './widget-inverter.component.scss',
  imports: [WidgetTitleComponent]
})
export class WidgetInverterComponent implements OnDestroy {
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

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

  private static readonly ROOT_PATTERN = 'self.electrical.inverters.*';
  /** Inverter/chargers (Victron Multis) publish their battery side under the charger with the same id. */
  private static readonly CHARGER_PATTERN = 'self.electrical.chargers.*';
  /** AC-coupled PV inverters (Victron publishes them as electrical.pvinverter.<id>). */
  private static readonly PV_PATTERNS = ['self.electrical.pvinverter.*', 'self.electrical.pvinverters.*'];
  private static readonly PATH_BATCH_WINDOW_MS = 500;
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
  private readonly data = inject(DataService);
  private readonly units = inject(UnitsService);
  private readonly destroyRef = inject(DestroyRef);

  private pathBatchTimerId: number | null = null;
  private initialPathPaintDone = false;
  private readonly pendingPathUpdates = new Map<string, { id: string; key: string; path: string; value: unknown; state: TState | null; charger?: boolean }>();
  /** Highest output current seen per inverter: the bar's scale when Signal K sets no rating. It never shrinks. */
  private readonly maxCurrentSeen = new Map<string, number>();

  protected readonly discoveredIds = signal<string[]>([]);
  protected readonly trackedIds = signal<string[]>([]);
  protected readonly inverters = signal<Record<string, InverterSnapshot>>({});
  /** AC-coupled PV found automatically: per PV inverter id, its total and per-line power, in W. */
  protected readonly pvPower = signal<Record<string, { total?: number | null; lines?: Record<string, number | null> }>>({});
  /** AC-coupled PV from the path set in the widget options, in W. */
  protected readonly pvManual = signal<number | null>(null);
  private readonly streams = inject(WidgetStreamsDirective, { optional: true });
  protected readonly showAcPv = computed(() => this.runtime.options()?.inverterShowAcPv === true);
  private readonly pvManualPath = computed(() => {
    const paths = this.runtime.options()?.paths;
    const path = paths && !Array.isArray(paths) ? (paths as Record<string, { path?: unknown } | undefined>)['acPvPower']?.path : undefined;
    return typeof path === 'string' && path.trim() ? path.trim() : null;
  });
  private readonly maxPvSeen = { value: 0 };
  /** Power path(s) of each PV inverter found, for their display ranges: the total, else per line. */
  private readonly pvPaths = new Map<string, { total?: string; lines: Record<string, string> }>();

  protected readonly visibleIds = computed(() => {
    const tracked = this.trackedIds();
    return tracked.length ? tracked : this.discoveredIds();
  });
  protected readonly layout = computed<InverterLayout>(() => this.runtime.options()?.inverterLayout === 'rows' ? 'rows' : 'flow');
  protected readonly ignoreZones = computed(() => this.runtime.options()?.ignoreZones ?? false);
  protected readonly palette = computed(() => {
    const theme = this.theme();
    return theme ? getColors(this.runtime.options()?.color ?? 'blue', theme) : null;
  });
  /** Title in the widget colour's dim tone, as other KIP widgets. */
  protected readonly labelColor = computed(() => this.palette()?.dim ?? 'var(--kip-contrast-dim-color)');

  protected readonly views = computed<InverterView[]>(() => {
    const theme = this.theme();
    const map = this.inverters();
    // AC PV can't be tied to a given inverter (neither the PV inverters found nor the path set in the
    // options name one), so it shows once, on the first inverter, and only feeds that inverter's
    // feed-in check. With a single inverter this is the system total, as before.
    const pvW = this.totalPvPower();
    return this.visibleIds()
      .map(id => map[id])
      .filter((s): s is InverterSnapshot => !!s && WidgetInverterComponent.hasReadings(s))
      .map((s, index) => this.buildView(WidgetInverterComponent.resolveOutput(s), theme, index === 0 ? pvW : null));
  });
  protected readonly hasInverters = computed(() => this.views().length > 0);

  constructor() {
    effect(() => {
      const cfg = this.runtime.options();
      if (!cfg) return;
      untracked(() => this.trackedIds.set(this.normalizeTracked(cfg)));
    });

    const tree = this.data.subscribePathTreeWithInitial(WidgetInverterComponent.ROOT_PATTERN);
    if (tree.initial.length) {
      for (const update of tree.initial) this.enqueuePathUpdate(update, true);
      this.flushPendingPathUpdates();
      this.initialPathPaintDone = true;
    }
    tree.live$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(update => this.enqueuePathUpdate(update));

    const chargers = this.data.subscribePathTreeWithInitial(WidgetInverterComponent.CHARGER_PATTERN);
    for (const update of chargers.initial) this.enqueueChargerUpdate(update);
    if (chargers.initial.length) this.flushPendingPathUpdates();
    chargers.live$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(update => this.enqueueChargerUpdate(update));

    // Found automatically: Victron-style electrical.pvinverter(s).<id>.
    for (const pattern of WidgetInverterComponent.PV_PATTERNS) {
      const pv = this.data.subscribePathTreeWithInitial(pattern);
      for (const update of pv.initial) this.applyPvUpdate(update);
      pv.live$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(update => this.applyPvUpdate(update));
    }

    // Set by hand: the AC PV power path in the widget options (any path, in W). Observed again whenever
    // the path changes: the streams helper drops the registration while the path is empty.
    effect(() => {
      const path = this.pvManualPath();
      untracked(() => {
        this.pvManual.set(null);
        if (!path) return;
        this.streams?.observe('acPvPower', update => {
          const value = update?.data?.value;
          this.pvManual.set(typeof value === 'number' && Number.isFinite(value) ? value : null);
        });
      });
    });
  }

  /** AC PV power per PV inverter: a total `power`, or `l1/l2/l3.power` per line (three-phase). */
  private applyPvUpdate(update: IPathUpdateWithPath): void {
    const match = /^self\.electrical\.pvinverters?\.([^.]+)\.(?:(l[123])\.)?power$/.exec(update.path);
    if (!match) return;
    const [, id, line] = match;
    const known = this.pvPaths.get(id) ?? { lines: {} };
    if (line) known.lines[line] = update.path; else known.total = update.path;
    this.pvPaths.set(id, known);
    const value = update.update?.data?.value;
    const watts = typeof value === 'number' && Number.isFinite(value) ? value : null;
    this.pvPower.update(current => {
      const prev = current[id] ?? {};
      const next = line ? { ...prev, lines: { ...prev.lines, [line]: watts } } : { ...prev, total: watts };
      return { ...current, [id]: next };
    });
  }

  ngOnDestroy(): void {
    if (this.pathBatchTimerId !== null) {
      clearTimeout(this.pathBatchTimerId);
      this.pathBatchTimerId = null;
    }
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
  public static hasReadings(raw: InverterSnapshot): boolean {
    const s = WidgetInverterComponent.resolveOutput(raw);
    return s.dcVoltage != null || s.acOutVoltage != null || s.acOutCurrent != null || s.acOutPower != null || s.acInVoltage != null;
  }

  /** Battery readings from the charger half of an inverter/charger; never adds an inverter of its own. */
  private enqueueChargerUpdate(update: IPathUpdateWithPath): void {
    const match = /^self\.electrical\.chargers\.([^.]+)\.(voltage|current|power|capacity\.stateOfCharge)$/.exec(update.path);
    if (!match) return;
    const [, id, key] = match;
    this.pendingPathUpdates.set(`${id}::charger.${key}`, { id, key, path: update.path, value: update.update?.data?.value ?? null, state: null, charger: true });
    if (this.initialPathPaintDone && this.pathBatchTimerId === null) {
      this.pathBatchTimerId = window.setTimeout(() => {
        this.pathBatchTimerId = null;
        this.flushPendingPathUpdates();
      }, WidgetInverterComponent.PATH_BATCH_WINDOW_MS);
    }
  }

  private enqueuePathUpdate(update: IPathUpdateWithPath, fromInitial = false): void {
    const match = WidgetInverterComponent.parsePath(update.path);
    if (!match) return;
    const value = update.update?.data?.value ?? null;
    const state = update.update?.state ?? null;
    this.pendingPathUpdates.set(`${match.id}::${match.key}`, { ...match, path: update.path, value, state });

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
    }, WidgetInverterComponent.PATH_BATCH_WINDOW_MS);
  }

  private flushPendingPathUpdates(): void {
    if (!this.pendingPathUpdates.size) return;
    const updates = [...this.pendingPathUpdates.values()];
    this.pendingPathUpdates.clear();

    const known = new Set(this.discoveredIds());
    let discovered = false;
    for (const u of updates) {
      if (!u.charger && !known.has(u.id)) { known.add(u.id); discovered = true; }
    }
    if (discovered) this.discoveredIds.set([...known].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })));

    this.inverters.update(current => {
      let next = current;
      let changed = false;
      for (const u of updates) {
        const inverter: InverterSnapshot = { ...(next[u.id] ?? { id: u.id }) };
        const applied = u.charger
          ? WidgetInverterComponent.applyChargerValue(inverter, u.key, u.value)
          : WidgetInverterComponent.applyValue(inverter, u.key, u.value, u.state, u.path);
        if (!applied) continue;
        if (!changed) { next = { ...next }; changed = true; }
        next[u.id] = inverter;
      }
      return changed ? next : current;
    });
  }

  /** Applies one Signal K value; false when nothing changed or the key is not used. */
  public static applyValue(s: InverterSnapshot, key: string, value: unknown, state: TState | null, path = ''): boolean {
    const field = KEY_FIELDS[key];
    if (!field) return false;
    const [name, stateName] = field;
    const next = name === 'name' || name === 'mode' ? (typeof value === 'string' && value.trim() ? value.trim() : null)
      : name === 'acInAvailable' || name === 'acInIgnored' ? (typeof value === 'boolean' ? value : typeof value === 'number' ? value !== 0 : null)
      : (typeof value === 'number' && Number.isFinite(value) ? value : null);

    const record = s as unknown as Record<string, unknown>;
    if (Object.is(record[name], next) && (!stateName || Object.is(record[stateName] ?? null, state ?? null))) return false;
    record[name] = next;
    if (stateName) record[stateName] = state;
    if (name === 'acOutCurrent' && path) s.acOutCurrentPath = path;
    if (name === 'acOutPower' && path) s.acOutPowerPath = path;
    if (name === 'acCurrent' && path) s.acCurrentPath = path;
    if (name === 'acPower' && path) s.acPowerPath = path;
    return true;
  }

  /**
   * The snapshot as read for display: each output reading from `acout.*`, else from the plain `ac.*`
   * when the acout value is absent (with its zone state and path); the shore limit from
   * `acin.1.currentLimit`, else `acin.currentLimit`. Both are stored apart so updates never overwrite each other.
   */
  public static resolveOutput(s: InverterSnapshot): InverterSnapshot {
    const out: InverterSnapshot = { ...s };
    if (s.acOutVoltage == null && s.acVoltage != null) {
      out.acOutVoltage = s.acVoltage;
      out.acOutVoltageState = s.acVoltageState;
    }
    if (s.acOutCurrent == null && s.acCurrent != null) {
      out.acOutCurrent = s.acCurrent;
      out.acOutCurrentState = s.acCurrentState;
      out.acOutCurrentPath = s.acCurrentPath;
    }
    if (s.acOutFrequency == null && s.acFrequency != null) out.acOutFrequency = s.acFrequency;
    if (s.acOutPower == null && s.acPower != null) {
      out.acOutPower = s.acPower;
      out.acOutPowerState = s.acPowerState;
      out.acOutPowerPath = s.acPowerPath;
    }
    out.acInCurrentLimit = s.acIn1CurrentLimit ?? s.acInCurrentLimit ?? null;
    return out;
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

  /** `s` is already resolved (see resolveOutput); `pvW` is the AC PV shown on this inverter, or null. */
  private buildView(s: InverterSnapshot, theme: ITheme | null, pvW: number | null): InverterView {
    const ignoreZones = this.ignoreZones();
    const color = this.palette()?.color ?? 'var(--kip-contrast-color)';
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

    // Output load. With a rating in W (a display range on acout.power in Signal K, else set in the widget):
    // power against it. Otherwise: current against the display range on acout.current in Signal K (with
    // its zones as bands), else the highest current seen.
    const ratedW = this.ratedPowerW(s);
    let fraction = 0;
    let loadText = '';
    let bands: InverterBand[] = [];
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
      const pct = (v: number) => Math.min(100, Math.max(0, v / range.max * 100));
      bands = theme && !ignoreZones && s.acOutCurrentPath
        ? this.zones(s.acOutCurrentPath, range.max, theme)
          .map(h => ({ left: pct(h.from), width: pct(h.to) - pct(h.from), color: h.color }))
          .filter(b => b.width > 0)
        : [];
    }
    const [powerText, powerUnit] = off ? ['0', 'W'] : formatPower(power);
    // Battery: dc.* when the inverter publishes it, else the charger half of the same unit.
    const batteryV = s.dcVoltage ?? s.chgVoltage ?? null;
    const batteryA = s.dcCurrent ?? s.chgCurrent ?? null;
    const dcPower = batteryV != null && batteryA != null ? Math.abs(batteryV * batteryA) : s.chgPower != null ? Math.abs(s.chgPower) : null;
    const modeLabel = titleCase(s.mode ?? '');
    const offColor = 'var(--kip-contrast-dim-color)';
    const valueColor = off ? offColor : zone(outputState, color);
    const dcParts = [s.soc != null ? `${Math.round(s.soc * 100)}%` : '', batteryA != null ? `${formatNumber(batteryA, 1)} A` : '',
      dcPower != null ? formatPower(dcPower).join(' ') : ''].filter(Boolean);

    return {
      id: s.id,
      name: this.resolveName(s),
      off,
      powerText,
      powerUnit,
      dcMain: batteryV != null ? `${formatNumber(batteryV, 1)} V` : '--',
      dcSub: dcParts.join(' · '),
      dcParts,
      charging: batteryA != null && batteryA > 0.2,
      feedingIn,
      acMain: s.acOutVoltage != null ? `${formatNumber(s.acOutVoltage, 0)} V` : '--',
      acSub: s.acOutFrequency != null ? `${formatNumber(s.acOutFrequency, 1)} Hz` : '',
      loadText,
      fraction,
      barColor: zone(s.acOutCurrentState, color),
      bands,
      shore: this.shoreView(s, theme, ignoreZones, color),
      pv: this.pvView(pvW, color),
      temperatureText: this.temperatureText(s.temperature),
      temperatureColor: zone(s.temperatureState, offColor),
      dcColor: zone(mostSevereState([s.dcVoltageState, s.dcCurrentState]), 'var(--kip-contrast-color)'),
      valueColor,
      unitColor: dimColor(valueColor, theme),
      stateText: modeLabel || (off ? 'Off' : ''),
      stateColor: modeLabel ? this.modeColor(mode, theme) : offColor,
    };
  }

  /** Mode chip colour: faults in the alarm colour, charging in green, everything else muted. */
  private modeColor(mode: string, theme: ITheme | null): string {
    if (!theme) return '';
    if (/fault|error|alarm|overload/.test(mode)) return theme.zoneAlarm;
    if (/charg|bulk|absorption|float/.test(mode)) return theme.green;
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
    const limit = s.acInCurrentLimit != null && s.acInCurrentLimit > 0 ? s.acInCurrentLimit : null;
    const key = `${s.id}.in`;
    const seen = Math.max(this.maxCurrentSeen.get(key) ?? 0, current);
    this.maxCurrentSeen.set(key, seen);
    const max = limit ?? Math.max(5, Math.ceil((seen * 1.1) / 5) * 5);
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
   * AC PV as a bar against its rating: the AC PV rating set in the widget, else the display range set
   * in Signal K on the PV power path(s), else the highest output seen. Greyed out at 0 W.
   */
  private pvView(watts: number | null, color: string): InverterPvView | null {
    if (watts == null) return null;
    const rated = this.runtime.options()?.inverterPvRatedPowerW;
    const rating = (typeof rated === 'number' && Number.isFinite(rated) && rated > 0 ? rated : null) ?? this.pvScaleW();
    this.maxPvSeen.value = Math.max(this.maxPvSeen.value, watts);
    const max = rating ?? Math.max(100, Math.ceil((this.maxPvSeen.value * 1.1) / 100) * 100);
    return {
      producing: watts > WidgetInverterComponent.PV_PRODUCING_W,
      text: `${formatNumber(watts, 0)}${rating != null ? ` / ${formatNumber(rating, 0)}` : ''} W`,
      fraction: clamp01(watts / max),
      barColor: color,
    };
  }

  /**
   * The inverter's rated output in W: the display range set in Signal K on its own acout.power, else
   * the single rating set in the widget options (for devices without one); null when neither is set.
   */
  private ratedPowerW(s: InverterSnapshot): number | null {
    const own = this.scaleUpper(s.acOutPowerPath);
    if (own != null) return own;
    const rated = this.runtime.options()?.inverterRatedPowerW;
    return typeof rated === 'number' && Number.isFinite(rated) && rated > 0 ? rated : null;
  }

  /**
   * The AC PV rating from Signal K: the display range on the PV power path set in the options, else on
   * each PV inverter found (its total power, else its lines added up), added up. Null when none is set.
   */
  private pvScaleW(): number | null {
    const manual = this.pvManualPath();
    if (manual) return this.scaleUpper(manual);
    let sum = 0;
    let any = false;
    for (const known of this.pvPaths.values()) {
      const total = this.scaleUpper(known.total);
      const lines = Object.values(known.lines).map(p => this.scaleUpper(p)).filter((v): v is number => v != null);
      const upper = total ?? (lines.length ? lines.reduce((a, b) => a + b, 0) : null);
      if (upper != null) { sum += upper; any = true; }
    }
    return any ? sum : null;
  }

  /** Upper end of the display range set in Signal K on a path; null when none is set. */
  private scaleUpper(path: string | null | undefined): number | null {
    if (!path) return null;
    const upper = this.data.getPathObject(path)?.meta?.displayScale?.upper;
    return typeof upper === 'number' && Number.isFinite(upper) && upper > 0 ? upper : null;
  }

  private temperatureText(kelvin: number | null | undefined): string {
    if (kelvin == null) return '';
    const unit = this.units.getDefaults()?.['Temperature'] ?? 'celsius';
    const value = this.units.convertToUnit(unit, kelvin);
    return value == null ? '' : `${formatNumber(value, 0)}${this.units.getSymbol(unit)}`;
  }

  /** The output current's scale: the inverter's rating as its display range in Signal K, else the highest current seen. */
  private currentRange(s: InverterSnapshot): { max: number; fromSignalK: boolean } {
    const scale = s.acOutCurrentPath ? this.data.getPathObject(s.acOutCurrentPath)?.meta?.displayScale : null;
    if (scale?.upper != null && scale.upper > 0) return { max: scale.upper, fromSignalK: true };
    const seen = Math.max(this.maxCurrentSeen.get(s.id) ?? 0, s.acOutCurrent ?? 0);
    this.maxCurrentSeen.set(s.id, seen);
    return { max: Math.max(5, Math.ceil((seen * 1.1) / 5) * 5), fromSignalK: false };
  }

  private zones(path: string, max: number, theme: ITheme) {
    const zones = this.data.getPathObject(path)?.meta?.zones as ISkZone[] | undefined;
    if (!Array.isArray(zones) || !zones.length) return [];
    return getHighlights(zones, theme, 'A', this.units, 0, max);
  }

  /** Names live in Signal K: the display name set on the output current, then the device's name, then the id. */
  private resolveName(s: InverterSnapshot): string {
    const displayName = s.acOutCurrentPath ? this.data.getPathObject(s.acOutCurrentPath)?.meta?.displayName?.trim() : '';
    return displayName || s.name || titleCase(s.id);
  }
}

/** Signal K keys under `electrical.inverters.<id>` and the snapshot field (and zone state field) each fills. */
const KEY_FIELDS: Record<string, [keyof InverterSnapshot, keyof InverterSnapshot | null] | undefined> = {
  'name': ['name', null],
  'inverterMode': ['mode', 'modeState'],
  'mode': ['mode', 'modeState'],
  'dc.voltage': ['dcVoltage', 'dcVoltageState'],
  'dc.current': ['dcCurrent', 'dcCurrentState'],
  'acout.voltage': ['acOutVoltage', 'acOutVoltageState'],
  'acout.current': ['acOutCurrent', 'acOutCurrentState'],
  'acout.frequency': ['acOutFrequency', null],
  'acout.power': ['acOutPower', 'acOutPowerState'],
  // Devices that publish only ac.* report their output there; used only where acout.* is absent.
  'ac.voltage': ['acVoltage', 'acVoltageState'],
  'ac.current': ['acCurrent', 'acCurrentState'],
  'ac.frequency': ['acFrequency', null],
  'ac.power': ['acPower', 'acPowerState'],
  'acin.voltage': ['acInVoltage', null],
  'acin.current': ['acInCurrent', 'acInCurrentState'],
  'acin.power': ['acInPower', null],
  'acin.currentLimit': ['acInCurrentLimit', null],
  'acin.1.currentLimit': ['acIn1CurrentLimit', null],
  'acState.acIn1Available': ['acInAvailable', null],
  'acState.ignoreAcIn1.state': ['acInIgnored', null],
  'temperature': ['temperature', 'temperatureState'],
};

/** "3.24" kW from 1 kW up, whole watts below. */
function formatPower(watts: number | null): [string, string] {
  if (watts == null) return ['--', 'W'];
  return Math.abs(watts) >= 1000 ? [formatNumber(watts / 1000, 2), 'kW'] : [formatNumber(watts, 0), 'W'];
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

function formatNumber(value: number, decimals: number): string {
  return value.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

function titleCase(text: string): string {
  return text.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').replace(/^./, c => c.toUpperCase());
}
