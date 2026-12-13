import { Component, DestroyRef, OnDestroy, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { DataService, IPathUpdateWithPath } from '../../core/services/data.service';
import { UnitsService } from '../../core/services/units.service';
import { AcLayout, IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import { ISkZone, TState } from '../../core/interfaces/signalk-interfaces';
import { dimColor, getColors, resolveZoneAwareColor } from '../../core/utils/themeColors.utils';
import { mostSevereState } from '../../core/utils/zone-state.util';
import { getHighlights } from '../../core/utils/zones-highlight.utils';
import { WidgetTitleComponent } from '../../core/components/widget-title/widget-title.component';
import type { ITheme } from '../../core/services/app-service';
import type { AcBand, AcLine, AcLineSnapshot, AcLineView, AcSnapshot, AcView } from './widget-ac.types';

/**
 * AC sources (Signal K `electrical.ac.<id>`: shore power, generator, inverter output) as rows,
 * cards or a compact strip. Current fills a bar against the limit set in Signal K (the current's
 * display range, e.g. a 16 A shore pedestal); zones on the current band the bar, and a reading in
 * a zone takes the zone colour.
 */
@Component({
  selector: 'widget-ac',
  templateUrl: './widget-ac.component.html',
  styleUrl: './widget-ac.component.scss',
  imports: [NgTemplateOutlet, WidgetTitleComponent]
})
export class WidgetAcComponent implements OnDestroy {
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  public static readonly DEFAULT_CONFIG: IWidgetSvcConfig = {
    color: 'blue',
    ignoreZones: false,
    acLayout: 'rows',
    ac: {
      trackedDevices: [],
      optionsById: {}
    }
  };

  private static readonly ROOT_PATTERN = 'self.electrical.ac.*';
  private static readonly PATH_BATCH_WINDOW_MS = 500;
  /** Below this a source counts as having no supply. */
  private static readonly OFF_VOLTS = 50;
  private static readonly LINES: AcLine[] = ['line1', 'line2', 'line3'];

  /** The cards' 270° arc (open at the bottom), measured as 100 so dash lengths are percentages. */
  protected readonly arcPath = 'M 21.7 78.3 A 40 40 0 1 1 78.3 78.3';

  private readonly runtime = inject(WidgetRuntimeDirective);
  private readonly data = inject(DataService);
  private readonly units = inject(UnitsService);
  private readonly destroyRef = inject(DestroyRef);

  private pathBatchTimerId: number | null = null;
  private initialPathPaintDone = false;
  private readonly pendingPathUpdates = new Map<string, { id: string; key: string; path: string; value: unknown; state: TState | null }>();
  /** Highest current seen per "<id>.<line>", the bar's scale when Signal K sets no range. It never shrinks. */
  private readonly maxCurrentSeen = new Map<string, number>();

  protected readonly discoveredIds = signal<string[]>([]);
  protected readonly trackedIds = signal<string[]>([]);
  protected readonly sources = signal<Record<string, AcSnapshot>>({});

  protected readonly visibleIds = computed(() => {
    const tracked = this.trackedIds();
    return tracked.length ? tracked : this.discoveredIds();
  });
  protected readonly layout = computed<AcLayout>(() => {
    const layout = this.runtime.options()?.acLayout;
    return layout === 'cards' || layout === 'compact' ? layout : 'rows';
  });
  protected readonly ignoreZones = computed(() => this.runtime.options()?.ignoreZones ?? false);
  protected readonly palette = computed(() => {
    const theme = this.theme();
    return theme ? getColors(this.runtime.options()?.color ?? 'blue', theme) : null;
  });
  /** Title in the widget colour's dim tone, as other KIP widgets. */
  protected readonly labelColor = computed(() => this.palette()?.dim ?? 'var(--kip-contrast-dim-color)');

  protected readonly views = computed<AcView[]>(() => {
    const theme = this.theme();
    const map = this.sources();
    return this.visibleIds()
      .map(id => map[id])
      .filter((s): s is AcSnapshot => !!s && WidgetAcComponent.hasReadings(s))
      .map(s => this.buildView(s, theme));
  });
  protected readonly hasSources = computed(() => this.views().length > 0);

  /**
   * Rows layout: each row's height in ems (a three-phase source has three phase lines in place of
   * one bar and a details line). Rows get heights in proportion, and the type scales so the total
   * fits the tile.
   */
  protected readonly rowEms = computed(() => this.views().map(v => (v.multiPhase ? 5.0 + 1.32 * v.lines.length : 7.1)));
  protected readonly rowsTemplate = computed(() => this.rowEms().map(em => `minmax(0, ${em}fr)`).join(' '));
  protected readonly emTotal = computed(() => this.rowEms().reduce((a, b) => a + b, 0));

  constructor() {
    effect(() => {
      const cfg = this.runtime.options();
      if (!cfg) return;
      untracked(() => this.trackedIds.set(this.normalizeTracked(cfg)));
    });

    const tree = this.data.subscribePathTreeWithInitial(WidgetAcComponent.ROOT_PATTERN);
    if (tree.initial.length) {
      for (const update of tree.initial) this.enqueuePathUpdate(update, true);
      this.flushPendingPathUpdates();
      this.initialPathPaintDone = true;
    }
    tree.live$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(update => this.enqueuePathUpdate(update));
  }

  ngOnDestroy(): void {
    if (this.pathBatchTimerId !== null) {
      clearTimeout(this.pathBatchTimerId);
      this.pathBatchTimerId = null;
    }
  }

  private normalizeTracked(cfg: IWidgetSvcConfig): string[] {
    const devices = cfg.ac?.trackedDevices;
    if (!Array.isArray(devices)) return [];
    const ids = devices
      .map(d => (d && typeof d.id === 'string' ? d.id.trim() : ''))
      .filter(id => id.length > 0);
    return [...new Set(ids)];
  }

  // ---- Data -------------------------------------------------------------------

  public static parsePath(path: string): { id: string; key: string } | null {
    const match = /^self\.electrical\.ac\.([^.]+)\.(.+)$/.exec(path);
    return match ? { id: match[1], key: match[2] } : null;
  }

  /**
   * Phase names Signal K and devices use (A/B/C, 1/2/3, L1/L2/L3) mapped to the three lines. Sources
   * numbering phases 0/1/2 are mapped in applyValue (see zeroBasedPhases).
   */
  public static lineOf(phase: string): AcLine | null {
    const p = phase.trim().toLowerCase();
    if (['a', '1', 'l1', 'line1', 'phase1', '0'].includes(p)) return 'line1';
    if (['b', '2', 'l2', 'line2', 'phase2'].includes(p)) return 'line2';
    if (['c', '3', 'l3', 'line3', 'phase3'].includes(p)) return 'line3';
    return null;
  }

  /** Lines that report a reading (voltage, current, power or frequency), in L1-L3 order. */
  public static activeLines(s: AcSnapshot): AcLine[] {
    return WidgetAcComponent.LINES.filter(l => {
      const line = s.lines[l];
      return !!line && (line.voltage != null || line.current != null || line.realPower != null || line.frequency != null);
    });
  }

  /** A source shows once it has a line reading or a total power. */
  public static hasReadings(s: AcSnapshot): boolean {
    return s.totalPower != null || WidgetAcComponent.activeLines(s).length > 0;
  }

  private enqueuePathUpdate(update: IPathUpdateWithPath, fromInitial = false): void {
    const match = WidgetAcComponent.parsePath(update.path);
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
    }, WidgetAcComponent.PATH_BATCH_WINDOW_MS);
  }

  private flushPendingPathUpdates(): void {
    if (!this.pendingPathUpdates.size) return;
    const updates = [...this.pendingPathUpdates.values()];
    this.pendingPathUpdates.clear();

    const known = new Set(this.discoveredIds());
    let discovered = false;
    for (const u of updates) {
      if (!known.has(u.id)) { known.add(u.id); discovered = true; }
    }
    if (discovered) this.discoveredIds.set([...known].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })));

    this.sources.update(current => {
      let next = current;
      let changed = false;
      for (const u of updates) {
        const prev = next[u.id] ?? { id: u.id, lines: {} };
        const source: AcSnapshot = { ...prev, lines: { ...prev.lines } };
        if (!WidgetAcComponent.applyValue(source, u.key, u.value, u.state, u.path)) continue;
        if (!changed) { next = { ...next }; changed = true; }
        next[u.id] = source;
      }
      return changed ? next : current;
    });
  }

  /** Applies one Signal K value to the source; false when nothing changed or the key is not used. */
  public static applyValue(s: AcSnapshot, key: string, value: unknown, state: TState | null, path = ''): boolean {
    const num = typeof value === 'number' && Number.isFinite(value) ? value : null;
    const text = typeof value === 'string' && value.trim() ? value.trim() : null;

    switch (key) {
      case 'name':
        if (s.name === text) return false;
        s.name = text;
        return true;
      case 'mode':
        if (s.mode === text && Object.is(s.modeState ?? null, state ?? null)) return false;
        s.mode = text;
        s.modeState = state;
        return true;
      case 'total.realPower':
        if (Object.is(s.totalPower, num)) return false;
        s.totalPower = num;
        return true;
    }

    // Per phase: phase.<A|B|C>.<metric>; flat voltage / current / frequency / realPower count as line 1.
    let line: AcLine | null = 'line1';
    let metric = key;
    const phase = /^phase\.([^.]+)\.([^.]+)$/.exec(key);
    if (phase) {
      const name = phase[1].trim();
      if (name === '0' && !s.zeroBasedPhases) {
        // Phases numbered 0/1/2: move what "1" and "2" filled (as lines 1 and 2) up one line.
        s.zeroBasedPhases = true;
        const { line1, line2 } = s.lines;
        s.lines = { ...(line1 ? { line2: line1 } : {}), ...(line2 ? { line3: line2 } : {}) };
      }
      line = s.zeroBasedPhases && /^[0-2]$/.test(name)
        ? WidgetAcComponent.LINES[Number(name)]
        : WidgetAcComponent.lineOf(name);
      metric = phase[2];
    }
    if (!line) return false;

    const field = METRIC_FIELDS[metric];
    if (!field) return false;

    const prev = s.lines[line] ?? {};
    const stateKey = STATE_FIELDS[field];
    if (Object.is(prev[field], num) && (!stateKey || Object.is(prev[stateKey] ?? null, state ?? null))) return false;
    const next: AcLineSnapshot = { ...prev, [field]: num };
    if (stateKey) next[stateKey] = state;
    if (field === 'current' && path) next.currentPath = path;
    s.lines[line] = next;
    return true;
  }

  // ---- Display model ------------------------------------------------------------

  private buildView(s: AcSnapshot, theme: ITheme | null): AcView {
    const ignoreZones = this.ignoreZones();
    const color = this.palette()?.color ?? 'var(--kip-contrast-color)';
    // A source with only a total power still shows, as one line without readings.
    const active = WidgetAcComponent.activeLines(s);
    const lines: AcLine[] = active.length ? active : ['line1'];
    const snapshots = lines.map(l => s.lines[l] ?? {});

    // Off: the device reports its voltage, and none of its lines have a supply.
    const volts = snapshots.map(l => l.voltage).filter((v): v is number => v != null);
    const off = volts.length > 0 && volts.every(v => v < WidgetAcComponent.OFF_VOLTS);

    // The source's readings take the colour of its most severe zone, as KIP colours a value in a zone.
    const zoneState = mostSevereState(
      [s.modeState ?? null, ...snapshots.flatMap(l => [l.voltageState ?? null, l.currentState ?? null, l.frequencyState ?? null])]);

    const lineViews = lines.map((l, i) => this.buildLine(s.id, l, snapshots[i], theme, ignoreZones, color));
    const busiest = lineViews.reduce((a, b) => (b.fraction > a.fraction ? b : a), lineViews[0]);
    const busiestSnap = snapshots[lineViews.indexOf(busiest)];
    const range = this.currentRange(s.id, lines[lineViews.indexOf(busiest)], busiestSnap);

    const power = s.totalPower ?? (snapshots.some(l => l.realPower != null)
      ? snapshots.reduce((sum, l) => sum + (l.realPower ?? 0), 0) : null);
    const [powerText, powerUnit] = formatPower(power);
    const frequency = snapshots.find(l => l.frequency != null)?.frequency ?? null;
    const voltage = volts.length ? volts.reduce((a, b) => a + b, 0) / volts.length : null;

    const offColor = 'var(--kip-contrast-dim-color)';
    const valueColor = off ? offColor : resolveZoneAwareColor(zoneState, color, theme, ignoreZones);
    return {
      id: s.id,
      // The name comes from a fixed line, the first with a current path, so it doesn't follow the load.
      name: this.resolveName(s, snapshots.find(l => l.currentPath) ?? snapshots[0]),
      off,
      powerText: off ? '0' : powerText,
      powerUnit: off ? 'W' : powerUnit,
      currentText: busiestSnap.current != null ? formatNumber(busiestSnap.current, 1) : '--',
      limitText: range.fromSignalK ? `${formatNumber(range.max, range.max < 10 ? 1 : 0)} A` : '',
      voltageText: voltage != null ? formatNumber(voltage, 0) : '--',
      frequencyText: frequency != null ? formatNumber(frequency, 1) : '--',
      multiPhase: lines.length > 1,
      lines: lineViews,
      fraction: off ? 0 : busiest.fraction,
      barColor: busiest.barColor,
      bands: busiest.bands,
      valueColor,
      unitColor: dimColor(valueColor, theme),
      inZone: !off && valueColor !== color,
      stateText: off ? 'Off' : titleCase(s.mode ?? ''),
    };
  }

  private buildLine(id: string, line: AcLine, l: AcLineSnapshot, theme: ITheme | null, ignoreZones: boolean, color: string): AcLineView {
    const range = this.currentRange(id, line, l);
    const current = l.current ?? 0;
    const fraction = Math.min(1, Math.max(0, current / range.max));
    const pct = (v: number) => Math.min(100, Math.max(0, v / range.max * 100));
    const bands: AcBand[] = theme && !ignoreZones && l.currentPath
      ? this.zones(l.currentPath, range.max, theme)
        .map(h => ({ left: pct(h.from), width: pct(h.to) - pct(h.from), color: h.color }))
        .filter(b => b.width > 0)
      : [];
    return {
      label: `L${line.slice(-1)}`,
      voltageText: l.voltage != null ? formatNumber(l.voltage, 0) : '--',
      currentText: l.current != null ? formatNumber(l.current, 1) : '--',
      fraction,
      // The bar takes the current's zone colour while it is in a zone.
      barColor: resolveZoneAwareColor(l.currentState, color, theme, ignoreZones),
      bands,
    };
  }

  /**
   * The current bar's scale: the display range Signal K sets on the current (the breaker or
   * inverter limit), else the highest current seen rounded up to the next 5 A, never shrinking.
   */
  private currentRange(id: string, line: AcLine, l: AcLineSnapshot): { max: number; fromSignalK: boolean } {
    const scale = l.currentPath ? this.data.getPathObject(l.currentPath)?.meta?.displayScale : null;
    if (scale?.upper != null && scale.upper > 0) return { max: scale.upper, fromSignalK: true };
    const key = `${id}.${line}`;
    const seen = Math.max(this.maxCurrentSeen.get(key) ?? 0, l.current ?? 0);
    this.maxCurrentSeen.set(key, seen);
    return { max: Math.max(5, Math.ceil((seen * 1.1) / 5) * 5), fromSignalK: false };
  }

  private zones(path: string, max: number, theme: ITheme) {
    const zones = this.data.getPathObject(path)?.meta?.zones as ISkZone[] | undefined;
    if (!Array.isArray(zones) || !zones.length) return [];
    return getHighlights(zones, theme, 'A', this.units, 0, max);
  }

  /** Names live in Signal K: the display name set on the current, then the name the device publishes, then the id. */
  private resolveName(s: AcSnapshot, line: AcLineSnapshot): string {
    const displayName = line.currentPath ? this.data.getPathObject(line.currentPath)?.meta?.displayName?.trim() : '';
    return displayName || s.name || titleCase(s.id);
  }
}

type LineField = 'voltage' | 'current' | 'frequency' | 'realPower';

/** Signal K metric names (per phase, or flat for a single-phase source) to line fields. */
const METRIC_FIELDS: Record<string, LineField | undefined> = {
  lineNeutralVoltage: 'voltage', voltage: 'voltage', current: 'current',
  frequency: 'frequency', realPower: 'realPower', power: 'realPower',
};

/** The zone state kept beside each field; power has none of its own. */
const STATE_FIELDS: Record<LineField, 'voltageState' | 'currentState' | 'frequencyState' | null> = {
  voltage: 'voltageState', current: 'currentState', frequency: 'frequencyState', realPower: null,
};

/** "3.24" kW from 1 kW up, whole watts below. */
function formatPower(watts: number | null): [string, string] {
  if (watts == null) return ['--', 'kW'];
  return Math.abs(watts) >= 1000 ? [formatNumber(watts / 1000, 2), 'kW'] : [formatNumber(watts, 0), 'W'];
}

function formatNumber(value: number, decimals: number): string {
  return value.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

function titleCase(id: string): string {
  return id.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').replace(/^./, c => c.toUpperCase());
}
