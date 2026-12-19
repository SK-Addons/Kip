import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import type { IPathUpdate } from '../../core/services/data.service';
import { WidgetDataDirective } from '../../core/directives/widget-data.directive';
import { UnitsService } from '../../core/services/units.service';
import { AcLayout, IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import { TState } from '../../core/interfaces/signalk-interfaces';
import { resolveZoneAwareColor } from '../../core/utils/themeColors.utils';
import { mostSevereState } from '../../core/utils/zone-state.util';
import { WidgetLayoutComponent } from '../../widget-kit/layout/widget-layout/widget-layout.component';
import type { ITheme } from '../../core/services/app-service';
import { controlColors } from '../../widget-kit/controls/control-colors';
import { autoScale, clamp01, formatNumber, formatPower, titleCase } from '../../widget-kit/devices/electrical-format';
import { ElectricalMeta, ValueAliases } from '../../widget-kit/devices/electrical-meta';
import { PathMetaStore } from '../../widget-kit/devices/path-meta-store';
import { DEVICE_PATHS_KEY, deviceDiscoveryPath, isDeviceShown } from '../../widget-kit/devices/device-discovery';
import type { AcLine, AcLineSnapshot, AcLineView, AcSnapshot, AcView } from './widget-ac.types';
import { trackedDeviceIds } from '../../core/utils/tracked-devices.util';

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
  imports: [NgTemplateOutlet, WidgetLayoutComponent]
})
export class WidgetAcComponent {
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  private static readonly ROOT_PATTERN = 'self.electrical.ac.*';

  public static readonly DEFAULT_CONFIG: IWidgetSvcConfig = {
    paths: { [DEVICE_PATHS_KEY]: deviceDiscoveryPath(WidgetAcComponent.ROOT_PATTERN, 'AC sources') },
    color: 'blue',
    ignoreZones: false,
    acLayout: 'rows',
    ac: {
      trackedDevices: [],
      optionsById: {}
    }
  };

  /** Below this a source counts as having no supply. */
  private static readonly OFF_VOLTS = 50;
  private static readonly LINES: AcLine[] = ['line1', 'line2', 'line3'];

  /** The cards' 270° arc (open at the bottom), measured as 100 so dash lengths are percentages. */
  protected readonly arcPath = 'M 21.7 78.3 A 40 40 0 1 1 78.3 78.3';

  private readonly runtime = inject(WidgetRuntimeDirective);
  private readonly streams = inject(WidgetDataDirective);
  private readonly units = inject(UnitsService);
  /** Signal K metadata of the AC paths, as their updates deliver it. */
  private readonly pathMeta = new PathMetaStore();
  private readonly meta = new ElectricalMeta(this.pathMeta.get, this.units);

  /** Highest current seen per "<id>.<phase name>", the bar's scale when Signal K sets no range. It never shrinks. */
  private readonly maxCurrentSeen = new Map<string, number>();
  /** Bumped when Signal K metadata changes on a source's current: recomputes the views. */
  private readonly metaRevision = signal(0);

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
  /** Name of the widget's colour. */
  protected readonly colorRole = computed(() => this.runtime.options()?.color ?? 'blue');
  /** Widget colour (readings, bars) and its dim tone (units), from the KIP palette. */
  protected readonly colors = computed(() => controlColors(this.colorRole(), this.theme()));

  protected readonly views = computed<AcView[]>(() => {
    this.metaRevision();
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
      untracked(() => this.trackedIds.set(trackedDeviceIds(cfg.ac?.trackedDevices)));
    });

    effect(() => {
      if (!this.runtime.options()) return;
      untracked(() => this.observeSources());
    });
  }

  // ---- Data -------------------------------------------------------------------

  public static parsePath(path: string): { id: string; key: string } | null {
    const match = /^self\.electrical\.ac\.([^.]+)\.(.+)$/.exec(path);
    return match ? { id: match[1], key: match[2] } : null;
  }

  /** Phase names Signal K and devices use (A/B/C, 1/2/3, L1/L2/L3) mapped to the three lines. */
  public static lineOf(phase: string): AcLine | null {
    const p = phase.trim().toLowerCase();
    if (['a', '1', 'l1', 'line1', 'phase1'].includes(p)) return 'line1';
    if (['b', '2', 'l2', 'line2', 'phase2'].includes(p)) return 'line2';
    if (['c', '3', 'l3', 'line3', 'phase3'].includes(p)) return 'line3';
    return null;
  }

  /**
   * The phases that report a reading (voltage, current, power or frequency) as [line, phase name],
   * in L1-L3 order. Names map through lineOf; a source numbering its phases from 0 (0/1/2) has them
   * mapped to L1-L3 in ascending order; flat keys are line 1. The first phase name (in order) to
   * reach a line takes it.
   */
  public static activeLines(s: AcSnapshot): [AcLine, string][] {
    const names = Object.keys(s.phases)
      .filter(name => WidgetAcComponent.hasLineReading(s.phases[name]))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    const zeroBased = names.includes('0');
    const byLine: Partial<Record<AcLine, string>> = {};
    for (const name of names) {
      const line = name === FLAT ? 'line1'
        : zeroBased && /^\d+$/.test(name) ? WidgetAcComponent.LINES[Number(name)] as AcLine | undefined
          : WidgetAcComponent.lineOf(name);
      if (line && byLine[line] === undefined) byLine[line] = name;
    }
    return WidgetAcComponent.LINES.filter(l => byLine[l] !== undefined).map(l => [l, byLine[l]!]);
  }

  private static hasLineReading(line: AcLineSnapshot | undefined): boolean {
    // Received, even with no reading now (null): the line keeps its place and shows '--'.
    return !!line && (line.voltage !== undefined || line.current !== undefined || line.realPower !== undefined || line.frequency !== undefined);
  }

  /** A source shows once it has a line reading or a total power, even with no reading now (null): it then shows '--'. */
  public static hasReadings(s: AcSnapshot): boolean {
    return s.totalPower !== undefined || WidgetAcComponent.activeLines(s).length > 0;
  }

  /**
   * Observes the AC source paths. The directive delivers the known ones at once, then each path's
   * latest update once per sample.
   */
  private observeSources(): void {
    this.streams.observe(DEVICE_PATHS_KEY, (update, path) => this.onPathUpdate(path, update));
  }

  /**
   * One AC path update: its metadata (name, limit, zones on a current) and its value. Returns
   * whether the widget uses the path: a reading, of a source it shows.
   */
  private onPathUpdate(path: string, update: IPathUpdate): boolean {
    const match = WidgetAcComponent.parsePath(path);
    if (!match) return false;
    // The name, the limit and the zones set in Signal K on a current can arrive or change after the values.
    if (this.pathMeta.record(path, update.meta) && /(^|\.)current$/.test(match.key)) {
      this.metaRevision.update(v => v + 1);
    }
    const { id, key } = match;
    if (!this.discoveredIds().includes(id)) {
      this.discoveredIds.update(ids => [...ids, id].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })));
    }
    this.sources.update(current => {
      const prev = current[id];
      const source: AcSnapshot = prev ? { ...prev, phases: { ...prev.phases } } : { id, phases: {} };
      if (!WidgetAcComponent.applyValue(source, key, update.data.value ?? null, update.state ?? null, path)) return current;
      return { ...current, [id]: source };
    });
    return WidgetAcComponent.isReading(key) && isDeviceShown(this.trackedIds(), id);
  }

  /**
   * Whether the key is a live reading applyValue reads: mode, total power, or a line reading of a
   * phase that maps to a line. The name is applied too, but it is descriptive (often sent once):
   * its staleness does not count.
   */
  private static isReading(key: string): boolean {
    if (key === 'mode' || key === 'total.realPower') return true;
    const phase = /^phase\.([^.]+)\.([^.]+)$/.exec(key);
    if (phase) {
      const phaseName = phase[1].trim();
      if (!/^\d+$/.test(phaseName) && !WidgetAcComponent.lineOf(phaseName)) return false;
    }
    return LINE_FIELDS.fieldOf(phase ? phase[2] : key) != null;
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

    // Per phase: phase.<name>.<metric>; flat voltage / current / frequency / realPower count as line 1.
    let phaseName = FLAT;
    let metric = key;
    const phase = /^phase\.([^.]+)\.([^.]+)$/.exec(key);
    if (phase) {
      phaseName = phase[1].trim();
      metric = phase[2];
      // Only names that can map to a line: L-names and letters (lineOf), or numbers.
      if (!/^\d+$/.test(phaseName) && !WidgetAcComponent.lineOf(phaseName)) return false;
    }

    const field = LINE_FIELDS.fieldOf(metric);
    if (!field) return false;
    const stateField = STATE_FIELDS[field];
    const prev = s.phases[phaseName];
    const line: AcLineSnapshot = prev ? { ...prev, readings: { ...prev.readings } } : { readings: {} };
    if (!LINE_FIELDS.store(line.readings, metric, { value: num, state: stateField ? state ?? null : null, path })) return false;

    // The field reads from its preferred key with a value (lineNeutralVoltage before voltage, realPower before power).
    const reading = LINE_FIELDS.resolve(line.readings, field);
    line[field] = typeof reading?.value === 'number' ? reading.value : null;
    if (stateField) line[stateField] = reading?.state ?? null;
    if (field === 'current') line.currentPath = reading?.path || undefined;
    s.phases[phaseName] = line;
    return true;
  }

  // ---- Display model ------------------------------------------------------------

  private buildView(s: AcSnapshot, theme: ITheme | null): AcView {
    const ignoreZones = this.ignoreZones();
    const colors = this.colors();
    const color = colors.color;
    // A source with only a total power still shows, as one line without readings.
    const active = WidgetAcComponent.activeLines(s);
    const lines: [AcLine, string][] = active.length ? active : [['line1', FLAT]];
    const snapshots = lines.map(([, name]) => s.phases[name] ?? { readings: {} });

    // Off: the device reports its voltage, and none of its lines have a supply.
    const volts = snapshots.map(l => l.voltage).filter((v): v is number => v != null);
    const off = volts.length > 0 && volts.every(v => v < WidgetAcComponent.OFF_VOLTS);

    // The source's readings take the colour of its most severe zone, as KIP colours a value in a zone.
    const zoneState = mostSevereState(
      [s.modeState ?? null, ...snapshots.flatMap(l => [l.voltageState ?? null, l.currentState ?? null, l.frequencyState ?? null])]);

    const built = lines.map(([line, name], i) => this.buildLine(s.id, line, name, snapshots[i], theme, ignoreZones, color));
    let busiestIndex = 0;
    built.forEach((b, i) => { if (b.view.fraction > built[busiestIndex].view.fraction) busiestIndex = i; });
    const busiest = built[busiestIndex];
    const busiestSnap = snapshots[busiestIndex];
    const range = busiest.range;

    // The published total (null: no reading now), else the sum of the lines that publish power;
    // none while one of them has no reading, as a partial sum is not the total.
    const powers = snapshots.map(l => l.realPower).filter(p => p !== undefined);
    const power = s.totalPower !== undefined ? s.totalPower
      : powers.length && !powers.includes(null) ? powers.reduce<number>((sum, p) => sum + (p ?? 0), 0) : null;
    const [powerText, powerUnit] = formatPower(power, 'kW');
    const frequency = snapshots.find(l => l.frequency != null)?.frequency ?? null;
    const voltage = volts.length ? volts.reduce((a, b) => a + b, 0) / volts.length : null;

    const offColor = 'var(--kip-contrast-dim-color)';
    const valueColor = off ? offColor : resolveZoneAwareColor(zoneState, color, theme, ignoreZones);
    return {
      id: s.id,
      // The name comes from a fixed line, the first with a current path, so it doesn't follow the load.
      name: this.meta.deviceName((snapshots.find(l => l.currentPath) ?? snapshots[0]).currentPath, s.name, s.id),
      off,
      powerText: off ? '0' : powerText,
      powerUnit: off ? 'W' : powerUnit,
      currentText: busiestSnap.current != null ? formatNumber(busiestSnap.current, 1) : '--',
      limitText: range.fromSignalK ? `${formatNumber(range.max, range.max < 10 ? 1 : 0)} A` : '',
      voltageText: voltage != null ? formatNumber(voltage, 0) : '--',
      frequencyText: frequency != null ? formatNumber(frequency, 1) : '--',
      multiPhase: lines.length > 1,
      lines: built.map(b => b.view),
      fraction: off ? 0 : busiest.view.fraction,
      barColor: busiest.view.barColor,
      bands: busiest.view.bands,
      valueColor,
      inZone: !off && valueColor !== color,
      stateText: off ? 'Off' : titleCase(s.mode ?? ''),
    };
  }

  /** One line's view, and the current range it was drawn against. */
  private buildLine(id: string, line: AcLine, phaseName: string, l: AcLineSnapshot, theme: ITheme | null, ignoreZones: boolean,
    color: string): { view: AcLineView; range: { max: number; fromSignalK: boolean } } {
    const range = this.currentRange(`${id}.${phaseName}`, l);
    return {
      range,
      view: {
        label: `L${line.slice(-1)}`,
        voltageText: l.voltage != null ? formatNumber(l.voltage, 0) : '--',
        currentText: l.current != null ? formatNumber(l.current, 1) : '--',
        fraction: clamp01((l.current ?? 0) / range.max),
        // The bar takes the current's zone colour while it is in a zone.
        barColor: resolveZoneAwareColor(l.currentState, color, theme, ignoreZones),
        bands: this.meta.zoneBands(l.currentPath, range.max, theme, ignoreZones),
      },
    };
  }

  /**
   * The current bar's scale: the display range Signal K sets on the current (the breaker or
   * inverter limit), else the highest current seen on that phase rounded up to the next 5 A,
   * never shrinking. `key` is "<id>.<phase name>", so the scale stays with its phase.
   */
  private currentRange(key: string, l: AcLineSnapshot): { max: number; fromSignalK: boolean } {
    const upper = this.meta.scaleUpper(l.currentPath);
    if (upper != null) return { max: upper, fromSignalK: true };
    const seen = Math.max(this.maxCurrentSeen.get(key) ?? 0, l.current ?? 0);
    this.maxCurrentSeen.set(key, seen);
    return { max: autoScale(seen, 5), fromSignalK: false };
  }
}

/** Phase name of the flat keys (`voltage`, `current`...) of a single-phase source: line 1. */
const FLAT = '';

type LineField = 'voltage' | 'current' | 'frequency' | 'realPower';

/** Signal K metric names (per phase, or flat for a single-phase source) for each line field, preferred first. */
const LINE_FIELDS = new ValueAliases<LineField>({
  voltage: ['lineNeutralVoltage', 'voltage'],
  current: ['current'],
  frequency: ['frequency'],
  realPower: ['realPower', 'power'],
});

/** The zone state kept beside each field; power has none of its own. */
const STATE_FIELDS: Record<LineField, 'voltageState' | 'currentState' | 'frequencyState' | null> = {
  voltage: 'voltageState', current: 'currentState', frequency: 'frequencyState', realPower: null,
};
