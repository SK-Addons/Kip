import {
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked
} from '@angular/core';
import {WidgetRuntimeDirective} from '../../core/directives/widget-runtime.directive';
import {WidgetStreamsDirective} from '../../core/directives/widget-streams.directive';
import type {IWidgetPath, IWidgetSvcConfig} from '../../core/interfaces/widgets-interface';
import {dimColor} from '../../core/utils/themeColors.utils';
import {DashboardService} from '../../core/services/dashboard.service';
import {SignalkRequestsService} from '../../core/services/signalk-requests.service';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {ITheme} from '../../core/services/app-service';
import { readingWidthEm, textWidthEm } from '../../core/utils/widget-text.util';
import { controlColors } from '../shared/control-colors';
import { formatClock, playBeep } from '../shared/racing';
import { WidgetTitleComponent } from '../../core/components/widget-title/widget-title.component';
import { UnitsService } from '../../core/services/units.service';

@Component({
  selector: 'widget-racer-line',
  templateUrl: './widget-racer-line.component.html',
  styleUrls: ['./widget-racer-line.component.scss'],
  imports: [WidgetTitleComponent]
})
export class WidgetRacerLineComponent {
  // Functional inputs (Host2 contract)
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  // Host2 directives/services
  protected readonly runtime = inject(WidgetRuntimeDirective);
  private readonly streams = inject(WidgetStreamsDirective);
  protected readonly dashboard = inject(DashboardService);
  private readonly signalk = inject(SignalkRequestsService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly units = inject(UnitsService);

  // Static config from legacy defaultConfig
  public static readonly DEFAULT_CONFIG: IWidgetSvcConfig = {
    supportAutomaticHistoricalSeries: false,
    displayName: 'DTS',
    filterSelfPaths: true,
    playBeeps: true,
    convertUnitTo: 'm',
    convertUnitToGroup: 'Length',
    numDecimal: 0,
    ignoreZones: true,
    color: 'contrast',
    enableTimeout: false,
    dataTimeout: 5,
    paths: {
      dtsPath: {
        description: 'Distance to Start Line',
        path: 'self.navigation.racing.distanceStartline',
        source: 'default',
        pathType: 'number',
        pathRequired: false,
        isPathConfigurable: false,
        convertUnitTo: 'm',
        showPathSkUnitsFilter: true,
        pathSkUnitsFilter: 'm',
        sampleTime: 500
      },
      lineLengthPath: {
        description: 'Length of the start line',
        path: 'self.navigation.racing.startLineLength',
        source: 'default',
        pathType: 'number',
        pathRequired: false,
        isPathConfigurable: false,
        convertUnitTo: 'm',
        showPathSkUnitsFilter: true,
        pathSkUnitsFilter: 'm',
        sampleTime: 1000
      },
      lineBiasPath: {
        description: 'Bias of the start line to starboard end',
        path: 'self.navigation.racing.stbLineBias',
        source: 'default',
        pathType: 'number',
        pathRequired: false,
        isPathConfigurable: false,
        convertUnitTo: 'm',
        showPathSkUnitsFilter: true,
        pathSkUnitsFilter: 'm',
        sampleTime: 1000
      },
      startLineNamePath: {
        description: 'The current named start line',
        path: 'self.navigation.racing.lines.startLineName',
        source: 'default',
        pathType: 'string',
        pathRequired: false,
        isPathConfigurable: false,
        convertUnitTo: undefined,
        showPathSkUnitsFilter: false,
        pathSkUnitsFilter: null,
        sampleTime: 1000
      },
      linesPath: {
        description: 'The known named lines',
        path: 'self.navigation.racing.lines.lines',
        source: 'default',
        pathType: null,
        pathRequired: false,
        isPathConfigurable: false,
        convertUnitTo: undefined,
        showPathSkUnitsFilter: false,
        pathSkUnitsFilter: null,
        sampleTime: 1000
      },
      ttlPath: {
        description: 'Time to sail to the start line in seconds',
        path: 'self.navigation.racing.timeToLine',
        source: 'default',
        pathType: 'number',
        pathRequired: false,
        isPathConfigurable: false,
        convertUnitTo: 's',
        showConvertUnitTo: false,
        showPathSkUnitsFilter: false,
        pathSkUnitsFilter: 's',
        sampleTime: 500
      },
      ttbPath: {
        description: 'Time to delay before sailing to the start line in seconds',
        path: 'self.navigation.racing.timeToBurn',
        source: 'default',
        pathType: 'number',
        pathRequired: false,
        isPathConfigurable: false,
        convertUnitTo: 's',
        showConvertUnitTo: false,
        showPathSkUnitsFilter: false,
        pathSkUnitsFilter: 's',
        sampleTime: 500
      },
    }
  };

  // State
  private readonly dts = signal<number | null>(null);
  private readonly lengthValue = signal<number | null>(null);
  private readonly biasValue = signal<number | null>(null);
  private readonly ttl = signal<number | null>(null);
  private readonly ttb = signal<number | null>(null);
  private readonly displayLineIndex = signal(0);
  private readonly lines = signal<string[]>([]);
  /** Named line in use (none for the default line), shown in the title band. */
  protected readonly startLineName = signal<string | null>(null);
  protected mode = signal<number>(0);

  private readonly cfg = computed<IWidgetSvcConfig>(() => this.runtime.options() ?? WidgetRacerLineComponent.DEFAULT_CONFIG);
  private readonly paths = computed<Record<string, IWidgetPath>>(() => (this.cfg().paths as Record<string, IWidgetPath> | undefined) ?? {});
  private readonly palette = computed(() => controlColors(this.cfg().color, this.theme()));
  protected readonly labelColor = computed(() => this.palette().dim);
  /** Reading colour: widget colour, then Alert under 20, Warn under 10, Alarm when over the line. */
  protected readonly dtsColor = computed(() => {
    const theme = this.theme();
    const color = this.palette().color;
    const dts = this.dts();
    if (!theme || !this.cfg().ignoreZones || !dts) return color;
    if (dts < 0) return theme.zoneAlarm;
    if (dts < 10) return theme.zoneWarn;
    if (dts < 20) return theme.zoneAlert;
    return color;
  });
  /** Unit: one tone lower than the value. */
  protected readonly dtsUnitColor = computed(() => dimColor(this.dtsColor(), this.theme()));

  protected readonly displayName = computed(() => this.cfg().displayName || 'DTS');
  protected readonly dtsText = computed(() => {
    const value = this.dts();
    return value === null ? '--' : value.toFixed(this.cfg().numDecimal ?? 0);
  });
  protected readonly dtsUnit = computed(() => this.units.getSymbol(this.paths()['dtsPath']?.convertUnitTo || 'm'));
  /** Distance and unit width in em (digits measured as 8; the unit at 0.32 em after a 0.08 em gap), for the fit-to-width size. */
  protected readonly readingEm = computed(() => readingWidthEm(this.dtsText(), 'bold') + 0.08 + textWidthEm(this.dtsUnit()) * 0.32);
  protected readonly ttlText = computed(() => formatClock(this.ttl() ?? 0));
  protected readonly ttbText = computed(() => formatClock(this.ttb() ?? 0));
  /** Widest time line (caption at 0.6 em, a 0.4 em gap, the time; digits as 8) in em, for the fit-to-width size. */
  protected readonly timesEm = computed(() => 0.6 * textWidthEm('TTL') + 0.4 +
    Math.max(readingWidthEm(this.ttlText(), 'bold'), readingWidthEm(this.ttbText(), 'bold')));
  /** Over the start line: distance to the line is negative. */
  protected readonly overLine = computed(() => (this.dts() ?? 0) < 0);

  /** Line length with its unit, as configured (decimals, unit). */
  protected readonly lineLengthValue = computed(() => {
    const pathCfg = this.paths()['lineLengthPath'];
    const length = this.lengthValue();
    if (!pathCfg?.path || length == null) return '';
    return `${this.applyDecorations(length.toFixed(this.cfg().numDecimal ?? 0))}${this.lengthSymbol(pathCfg.convertUnitTo)}`;
  });
  /** Line bias at each end: what each end gains (+) or loses (-), with its unit. */
  private readonly biasTexts = computed(() => {
    const pathCfg = this.paths()['lineBiasPath'];
    const bias = this.biasValue();
    if (!pathCfg?.path || bias == null) return { port: '', stbd: '' };
    const decimals = this.cfg().numDecimal ?? 0;
    const unit = this.lengthSymbol(pathCfg.convertUnitTo);
    return bias < 0
      ? { port: '+' + (-bias).toFixed(decimals) + unit, stbd: bias.toFixed(decimals) + unit }
      : { port: (-bias).toFixed(decimals) + unit, stbd: '+' + bias.toFixed(decimals) + unit };
  });
  protected readonly portBiasValue = computed(() => this.biasTexts().port);
  protected readonly stbBiasValue = computed(() => this.biasTexts().stbd);

  constructor() {
    // Observe dtsPath
    effect(() => {
      const pathCfg = this.paths()['dtsPath'];
      if (!pathCfg?.path) return;
      untracked(() => this.streams.observe('dtsPath', pkt => {
        this.dts.set(pkt?.data?.value ?? null);
      }));
    });

    // Observe lineLengthPath
    effect(() => {
      const pathCfg = this.paths()['lineLengthPath'];
      if (!pathCfg?.path) return;
      untracked(() => this.streams.observe('lineLengthPath', pkt => {
        this.lengthValue.set(pkt?.data?.value ?? null);
      }));
    });

    // Observe lineBiasPath
    effect(() => {
      const pathCfg = this.paths()['lineBiasPath'];
      if (!pathCfg?.path) return;
      untracked(() => this.streams.observe('lineBiasPath', pkt => {
        this.biasValue.set(pkt?.data?.value ?? null);
      }));
    });

    // Observe Start Line Name
    effect(() => {
      const pathCfg = this.paths()['startLineNamePath'];
      if (!pathCfg?.path) return;
      untracked(() => this.streams.observe('startLineNamePath', pkt => {
        this.startLineName.set(pkt?.data?.value ?? null);
        const index = this.lines().indexOf(this.startLineName() ?? '');
        this.displayLineIndex.set(index >= 0 ? index : 0);
      }));
    });

    // Observe lines
    effect(() => {
      const pathCfg = this.paths()['linesPath'];
      if (!pathCfg?.path) return;
      untracked(() => this.streams.observe('linesPath', pkt => {
        const lines = ['Default'];
        let index = 0;
        if (pkt?.data?.value && Array.isArray(pkt.data.value)) {
          for (const line of pkt.data.value) {
            if (line.startLineName) {
              if (line.startLineName === this.startLineName()) index = lines.length;
              lines.push(line.startLineName);
            }
          }
        }
        this.lines.set(lines);
        this.displayLineIndex.set(index);
      }));
    });

    // Stream: TTL
    effect(() => {
      const path = this.paths()['ttlPath']?.path;
      if (!path) {
        return;
      }
      untracked(() => this.streams.observe('ttlPath', pkt => {
        this.ttl.set(pkt?.data?.value ?? null);
      }));
    });

    // Stream: TTB
    effect(() => {
      const path = this.paths()['ttbPath']?.path;
      if (!path) {
        return;
      }
      untracked(() => this.streams.observe('ttbPath', pkt => {
        this.ttb.set(pkt?.data?.value ?? null);
      }));
    });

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
    return this.signalk.putRequest('navigation.racing.setStartLine', {end, position: 'bow'}, this.id()) ?? '';
  }

  public adjustLineEnd(end: string, delta: number, rotateRadians: number): string {
    return this.signalk.putRequest('navigation.racing.setStartLine', {end, delta, rotate: rotateRadians}, this.id()) ?? '';
  }

  public nextDisplayLineName() {
    this.displayLineIndex.update(i => (i + 1 >= this.lines().length ? 0 : i + 1));
  }

  public getDisplayLineName(): string {
    return this.lines()[this.displayLineIndex()] || 'Default';
  }

  public isDisplayLineCurrent(): boolean {
    return this.getDisplayLineName() === (this.startLineName() || 'Default');
  }

  public setStartLine(name: string) {
    const startLineName = (name === 'Default' || !name) ? null : name;
    this.signalk.putRequest(
      'navigation.racing.setStartLineName',
      { startLineName },
      this.id()
    );
    this.mode.set(0);
  }

  public toRadians(deg: number): number {
    return deg * (Math.PI / 180);
  }
  /** Length unit symbol; feet as the prime sign (′), as KIP showed it. */
  private lengthSymbol(unit: string | undefined): string {
    return unit === 'feet' ? '′' : this.units.getSymbol(unit);
  }

  private applyDecorations(txt: string): string {
    switch (this.paths()['dtsPath']?.convertUnitTo) {
      case 'percent':
      case 'percentraw':
        return txt + '%';
      default:
        return txt;
    }
  }

  private beep(frequency = 440, duration = 100) {
    if (this.runtime.options()?.playBeeps) playBeep(frequency, duration);
  }
}
