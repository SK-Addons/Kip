import { Component, DestroyRef, OnDestroy, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { WidgetStreamsDirective } from '../../core/directives/widget-streams.directive';
import { DataService, IPathUpdateWithPath } from '../../core/services/data.service';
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
import type { InverterPvView, InverterShoreView, InverterSnapshot, InverterView } from './widget-inverter.types';

/** A Signal K update waiting for the next batch: an inverter reading, the battery side from its charger, or AC PV. */
type PendingUpdate =
  | { kind: 'inverter'; id: string; key: string; path: string; value: unknown; state: TState | null }
  | { kind: 'charger'; id: string; key: string; value: unknown }
  | { kind: 'pv'; id: string; line: string | null; path: string; value: unknown };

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
  /** AC PV power of a PV inverter: its total, or one line's. */
  private static readonly PV_POWER_PATH = /^self\.electrical\.pvinverters?\.([^.]+)\.(?:(l[123])\.)?power$/;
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
  private readonly meta = new ElectricalMeta(this.data, this.units);

  private pathBatchTimerId: number | null = null;
  private initialPathPaintDone = false;
  private readonly pendingPathUpdates = new Map<string, PendingUpdate>();
  /** Every inverter id seen under electrical.inverters (discoveredIds, as a set). */
  private readonly inverterIds = new Set<string>();
  /** Latest charger readings for ids not (yet) seen as inverters: plain chargers, or an inverter/charger not discovered yet. */
  private readonly parkedChargerUpdates = new Map<string, PendingUpdate>();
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
  private readonly streams = inject(WidgetStreamsDirective, { optional: true });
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

    const tree = this.data.subscribePathTreeWithInitial(WidgetInverterComponent.ROOT_PATTERN);
    if (tree.initial.length) {
      for (const update of tree.initial) this.enqueuePathUpdate(update, true);
      this.flushPendingPathUpdates();
      this.initialPathPaintDone = true;
    }
    tree.live$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(update => this.enqueuePathUpdate(update));
    // The name, the ratings and the zones set in Signal K on an output can arrive or change after the values.
    tree.meta$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(path => {
      const match = WidgetInverterComponent.parsePath(path);
      const field = match && INVERTER_FIELDS.fieldOf(match.key);
      if (field && PATH_FIELDS[field] && this.inverters()[match.id]) this.metaChanged();
    });

    const chargers = this.data.subscribePathTreeWithInitial(WidgetInverterComponent.CHARGER_PATTERN);
    for (const update of chargers.initial) this.enqueueChargerUpdate(update, true);
    this.flushPendingPathUpdates();
    chargers.live$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(update => this.enqueueChargerUpdate(update));

    // Found automatically: Victron-style electrical.pvinverter(s).<id>, observed only while AC PV is shown.
    effect(onCleanup => {
      if (!this.showAcPv()) return;
      const subscriptions = new Subscription();
      untracked(() => {
        for (const pattern of WidgetInverterComponent.PV_PATTERNS) {
          const pv = this.data.subscribePathTreeWithInitial(pattern);
          for (const update of pv.initial) this.enqueuePvUpdate(update, true);
          subscriptions.add(pv.live$.subscribe(update => this.enqueuePvUpdate(update)));
          subscriptions.add(pv.meta$.subscribe(path => {
            if (WidgetInverterComponent.PV_POWER_PATH.test(path)) this.metaChanged();
          }));
        }
        this.flushPendingPathUpdates();
      });
      onCleanup(() => {
        subscriptions.unsubscribe();
        for (const [key, update] of this.pendingPathUpdates) {
          if (update.kind === 'pv') this.pendingPathUpdates.delete(key);
        }
        this.pvPaths.clear();
        this.pvPower.set({});
      });
    });

    // Set by hand: the AC PV power path in the widget options (any path, in W). Observed again whenever
    // the path changes: the streams helper drops the registration while the path is empty.
    effect(onCleanup => {
      const path = this.pvManualPath();
      untracked(() => {
        this.pvManual.set(null);
        if (!path) return;
        const metaChanges = this.data.subscribePathTreeWithInitial(path).meta$.subscribe(changed => {
          if (changed === path) this.metaChanged();
        });
        onCleanup(() => metaChanges.unsubscribe());
        this.streams?.observe('acPvPower', update => {
          const value = update?.data?.value;
          this.pvManual.set(typeof value === 'number' && Number.isFinite(value) ? value : null);
        });
      });
    });
  }

  ngOnDestroy(): void {
    if (this.pathBatchTimerId !== null) {
      clearTimeout(this.pathBatchTimerId);
      this.pathBatchTimerId = null;
    }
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

  private enqueuePathUpdate(update: IPathUpdateWithPath, fromInitial = false): void {
    const match = WidgetInverterComponent.parsePath(update.path);
    if (!match) return;
    this.enqueue(`${match.id}::${match.key}`, {
      kind: 'inverter', ...match, path: update.path, value: update.update?.data?.value ?? null, state: update.update?.state ?? null
    }, fromInitial);
  }

  /**
   * Battery readings from the charger half of an inverter/charger; never adds an inverter of its own.
   * Readings of chargers that are not inverters are parked, so plain chargers don't rebuild the view.
   */
  private enqueueChargerUpdate(update: IPathUpdateWithPath, fromInitial = false): void {
    const match = /^self\.electrical\.chargers\.([^.]+)\.(voltage|current|power|capacity\.stateOfCharge)$/.exec(update.path);
    if (!match) return;
    const [, id, key] = match;
    const pending: PendingUpdate = { kind: 'charger', id, key, value: update.update?.data?.value ?? null };
    const pendingKey = `${id}::charger.${key}`;
    if (this.inverterIds.has(id)) this.enqueue(pendingKey, pending, fromInitial);
    else this.parkedChargerUpdates.set(pendingKey, pending);
  }

  /** AC PV power per PV inverter: a total `power`, or `l1/l2/l3.power` per line (three-phase). */
  private enqueuePvUpdate(update: IPathUpdateWithPath, fromInitial = false): void {
    const match = WidgetInverterComponent.PV_POWER_PATH.exec(update.path);
    if (!match) return;
    const [, id, line] = match;
    this.enqueue(`pv::${update.path}`, { kind: 'pv', id, line: line ?? null, path: update.path, value: update.update?.data?.value ?? null }, fromInitial);
  }

  private enqueue(key: string, update: PendingUpdate, fromInitial: boolean): void {
    this.pendingPathUpdates.set(key, update);
    if (!fromInitial) this.scheduleFlush();
  }

  /** The first live update paints at once (when nothing came with the initial values); later ones in batches. */
  private scheduleFlush(): void {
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

    // New inverters, then the charger readings parked until their inverter showed up.
    let discovered = false;
    for (const u of updates) {
      if (u.kind === 'inverter' && !this.inverterIds.has(u.id)) { this.inverterIds.add(u.id); discovered = true; }
    }
    if (discovered) {
      this.discoveredIds.set([...this.inverterIds].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })));
      for (const [key, u] of this.parkedChargerUpdates) {
        if (!this.inverterIds.has(u.id)) continue;
        updates.push(u);
        this.parkedChargerUpdates.delete(key);
      }
    }

    this.applyInverterUpdates(updates);
    this.applyPvUpdates(updates);
  }

  /** Applies inverter and charger readings, copying each inverter's snapshot once per batch. */
  private applyInverterUpdates(updates: PendingUpdate[]): void {
    const current = this.inverters();
    const drafts = new Map<string, InverterSnapshot>();
    const changed = new Set<string>();
    for (const u of updates) {
      if (u.kind === 'pv') continue;
      let draft = drafts.get(u.id);
      if (!draft) {
        const prev = current[u.id];
        draft = prev ? { ...prev, readings: { ...prev.readings } } : { id: u.id, readings: {} };
        drafts.set(u.id, draft);
      }
      const applied = u.kind === 'charger'
        ? WidgetInverterComponent.applyChargerValue(draft, u.key, u.value)
        : WidgetInverterComponent.applyValue(draft, u.key, u.value, u.state, u.path);
      if (applied) changed.add(u.id);
    }
    if (!changed.size) return;
    const next = { ...current };
    for (const id of changed) next[id] = drafts.get(id)!;
    this.inverters.set(next);
  }

  /** Applies AC PV readings; the PV state stays the same object when no value changed. */
  private applyPvUpdates(updates: PendingUpdate[]): void {
    const pv = updates.filter((u): u is Extract<PendingUpdate, { kind: 'pv' }> => u.kind === 'pv');
    if (!pv.length) return;
    this.pvPower.update(current => {
      let next = current;
      for (const u of pv) {
        const known = this.pvPaths.get(u.id) ?? { lines: {} };
        if (u.line) known.lines[u.line] = u.path; else known.total = u.path;
        this.pvPaths.set(u.id, known);

        const watts = typeof u.value === 'number' && Number.isFinite(u.value) ? u.value : null;
        const prev = next[u.id] ?? {};
        if (Object.is(u.line ? prev.lines?.[u.line] : prev.total, watts)) continue;
        if (next === current) next = { ...current };
        next[u.id] = u.line ? { ...prev, lines: { ...prev.lines, [u.line]: watts } } : { ...prev, total: watts };
      }
      return next;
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
const STATE_FIELDS: Partial<Record<InverterField, keyof InverterSnapshot>> = {
  mode: 'modeState', dcVoltage: 'dcVoltageState', dcCurrent: 'dcCurrentState', acOutVoltage: 'acOutVoltageState',
  acOutCurrent: 'acOutCurrentState', acOutPower: 'acOutPowerState', acInCurrent: 'acInCurrentState', temperature: 'temperatureState',
};

/** The full path kept beside a field, for its display range, zones and display name. */
const PATH_FIELDS: Partial<Record<InverterField, keyof InverterSnapshot>> = {
  acOutCurrent: 'acOutCurrentPath', acOutPower: 'acOutPowerPath',
};
