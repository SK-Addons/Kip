import {
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  linkedSignal,
  signal
} from '@angular/core';
import { widgetConfig } from '../../widget-kit/runtime/widget-runtime.directive';
import {WidgetDataDirective} from '../../widget-kit/runtime/widget-data.directive';
import { combine, liveValue, readingText, type Reading } from '../../widget-kit/runtime/widget-reading';
import {SignalkRequestsService} from '../../core/signalk/signalk-requests.service';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {ITheme} from '../../core/theme/theme.service';
import { readingWidthEm, textWidthEm, unitWidthEm } from '../../widget-kit/text/text.util';
import { formatNumber } from '../../widget-kit/text/number-format.util';
import { StaleReadingDirective } from '../../widget-kit/stale/stale-reading.directive';
import { controlColors } from '../../widget-kit/controls/control-colors';
import { formatClock, RACER_ERROR_LABEL } from '../../widget-kit/racing/racing';
import { SoundService } from '../../core/platform/sound.service';
import { WidgetLayoutComponent } from '../../widget-kit/layout/layout.component';
import { UnitsService } from '../../core/data/units.service';
import { DEFAULT_CONFIG, PATHS } from './widget-racer-line.config';

/** The line without a name. */
const DEFAULT_LINE = 'Default';

/** The names in the plugin's list of lines. */
function lineNames(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  return list.map((line: { startLineName?: string } | null) => line?.startLineName).filter(name => !!name) as string[];
}

function sameNames(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((name, i) => name === b[i]);
}

@Component({
  selector: 'widget-racer-line',
  templateUrl: './widget-racer-line.component.html',
  styleUrls: ['./widget-racer-line.component.scss'],
  imports: [WidgetLayoutComponent, StaleReadingDirective]
})
export class WidgetRacerLineComponent {
  // Functional inputs (Host2 contract)
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  private readonly sound = inject(SoundService);
  private readonly streams = inject(WidgetDataDirective);
  private readonly signalk = inject(SignalkRequestsService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly units = inject(UnitsService);

  /** What the last row shows: 0 the line's bias and length, then the keys. */
  protected mode = signal<number>(0);

  private readonly dts = this.streams.reading<number>('dtsPath');
  protected readonly ttl = this.streams.reading<number>('ttlPath');
  protected readonly ttb = this.streams.reading<number>('ttbPath');
  protected readonly bias = this.streams.reading<number>('lineBiasPath', () => this.mode() === 0);
  // Settings of the line: the plugin sends them when they change only, so that says nothing of how old they are.
  private readonly length = this.streams.reading<number>('lineLengthPath', () => false);
  private readonly lineName = this.streams.reading<string>('startLineNamePath', () => false);
  private readonly lineList = this.streams.reading<unknown>('linesPath', () => false);

  /** Named line in use (none for the default line), shown beside the title. */
  protected readonly startLineName = computed(() => this.lineName().value);
  private readonly lines = computed(() => [DEFAULT_LINE, ...lineNames(this.lineList().value)], { equal: sameNames });
  /** The line the Line key is at: the one in use, until the user looks at another. */
  private readonly displayLineIndex = linkedSignal(() => Math.max(0, this.lines().indexOf(this.startLineName() || DEFAULT_LINE)));

  private readonly cfg = widgetConfig(DEFAULT_CONFIG, PATHS);
  /** Name of the widget's colour. */
  protected readonly colorRole = computed(() => this.cfg().color ?? 'contrast');
  private readonly palette = computed(() => controlColors(this.colorRole(), this.theme()));
  /** Reading colour: widget colour, then Alert under 20, Warn under 10, Alarm when over the line. */
  protected readonly dtsColor = computed(() => {
    const theme = this.theme();
    const color = this.palette().color;
    const dts = liveValue(this.dts()); // in metres, whatever the unit shown
    if (!theme || !this.cfg().ignoreZones || dts === null) return color;
    if (dts < 0) return theme.zoneAlarm;
    if (dts < 10) return theme.zoneWarn;
    if (dts < 20) return theme.zoneAlert;
    return color;
  });

  protected readonly title = computed(() => this.cfg().title || 'DTS');
  /** The distance to the line, in the unit the user chose. */
  protected readonly distance = computed(() => this.inUnit(this.dts()));
  protected readonly dtsText = computed(() => readingText(this.distance().value, this.decimals()));
  /** Distance and unit width in em (digits measured as 8), for the fit-to-width size. */
  protected readonly readingEm = computed(() => readingWidthEm(this.dtsText(), 'bold') + unitWidthEm(this.distance().unit));
  protected readonly ttlText = computed(() => formatClock(this.ttl().value));
  protected readonly ttbText = computed(() => formatClock(this.ttb().value));
  /** Widest time line (caption at 0.6 em, a 0.4 em gap, the time; digits as 8) in em, for the fit-to-width size. */
  protected readonly timesEm = computed(() => 0.6 * textWidthEm('TTL') + 0.4 +
    Math.max(readingWidthEm(this.ttlText(), 'bold'), readingWidthEm(this.ttbText(), 'bold')));
  /** Over the start line: distance to the line is negative. Not with an old distance: the boat may be back. */
  protected readonly overLine = computed(() => (liveValue(this.dts()) ?? 0) < 0);

  /** Line length with its unit; empty without one. */
  protected readonly lineLengthValue = computed(() => this.lengthText(this.length()));
  /** Line bias at each end: what each end gains (+) or loses (-), with its unit; empty without one. */
  protected readonly portBiasValue = computed(() => this.lengthText(combine([this.bias()], (bias: number) => -bias), true));
  protected readonly stbBiasValue = computed(() => this.lengthText(this.bias(), true));
  private readonly decimals = computed(() => this.cfg().numDecimal ?? 0);

  constructor() {
    // Request feedback beep
    this.signalk.subscribeRequest().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(result => {
      if (result.widgetUUID === this.id()) {
        if (result.statusCode === 200) this.beep(600, 20);
      }
    });
  }

  // Interaction methods
  public toggleMode(): void {
    this.mode.update(v => (v + 1) % 5);
  }

  public setLineEnd(end: string): string {
    return this.signalk.putRequest('navigation.racing.setStartLine', {end, position: 'bow'}, this.id(), RACER_ERROR_LABEL) ?? '';
  }

  public adjustLineEnd(end: string, delta: number, rotateRadians: number): string {
    return this.signalk.putRequest('navigation.racing.setStartLine', {end, delta, rotate: rotateRadians}, this.id(), RACER_ERROR_LABEL) ?? '';
  }

  public nextDisplayLineName() {
    this.displayLineIndex.update(i => (i + 1 >= this.lines().length ? 0 : i + 1));
  }

  public getDisplayLineName(): string {
    return this.lines()[this.displayLineIndex()] || DEFAULT_LINE;
  }

  public isDisplayLineCurrent(): boolean {
    return this.getDisplayLineName() === (this.startLineName() || DEFAULT_LINE);
  }

  public setStartLine(name: string) {
    const startLineName = (name === DEFAULT_LINE || !name) ? null : name;
    this.signalk.putRequest(
      'navigation.racing.setStartLineName',
      { startLineName },
      this.id(),
      RACER_ERROR_LABEL
    );
    this.mode.set(0);
  }

  public toRadians(deg: number): number {
    return deg * (Math.PI / 180);
  }

  /** A reading in metres, in the unit the user chose. */
  private inUnit(metres: Reading<number>): Reading<number> {
    const unit = this.cfg().convertUnitTo || 'm';
    return combine([metres], (value: number) => this.units.convertToUnit(unit, value) as number, this.units.getSymbol(unit));
  }

  /** A length with its unit; feet as the prime sign (′), as KIP showed it. */
  private lengthText(metres: Reading<number>, signed = false): string {
    const { value, unit } = this.inUnit(metres);
    if (value === null) return '';
    return formatNumber(value, this.decimals(), { signed }) + (this.cfg().convertUnitTo === 'feet' ? '′' : unit);
  }

  private beep(frequency = 440, duration = 100) {
    if (this.cfg().playBeeps) this.sound.beep(frequency, duration);
  }
}
