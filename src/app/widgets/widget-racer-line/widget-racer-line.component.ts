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
import {getColors} from '../../core/utils/themeColors.utils';
import {DashboardService} from '../../core/services/dashboard.service';
import {SignalkRequestsService} from '../../core/services/signalk-requests.service';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {ITheme} from '../../core/services/app-service';
import { textWidthEm } from '../../core/utils/widget-text.util';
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
  private lengthValue: number | null = null;
  private biasValue: number | null = null;
  private readonly ttl = signal<number | null>(null);
  private readonly ttb = signal<number | null>(null);
  protected labelColor = signal<string>('');
  private valueColor = '';
  /** Reading colour: widget colour, then Alert under 20, Warn under 10, Alarm when over the line. */
  protected readonly dtsColor = signal('');
  private readonly displayLineIndex = signal(0);
  private readonly lines = signal<string[]>([]);
  private readonly startLineName = signal<string | null>(null);

  protected readonly displayName = computed(() => (this.runtime.options() ?? WidgetRacerLineComponent.DEFAULT_CONFIG).displayName || 'DTS');
  protected readonly dtsText = computed(() => {
    const value = this.dts();
    return value === null ? '--' : value.toFixed((this.runtime.options() ?? WidgetRacerLineComponent.DEFAULT_CONFIG).numDecimal ?? 0);
  });
  protected readonly dtsUnit = computed(() => this.units.getSymbol(this.pathsRecord['dtsPath']?.convertUnitTo || 'm'));
  /** Distance and unit width in em (digits measured as 8; the unit at 0.32 em after a 0.08 em gap), for the fit-to-width size. */
  protected readonly readingEm = computed(() => textWidthEm(this.dtsText().replace(/\d/g, '8'), 'bold') + 0.08 + textWidthEm(this.dtsUnit()) * 0.32);
  protected readonly ttlText = computed(() => this.toHHMMSS(this.ttl() ?? 0));
  protected readonly ttbText = computed(() => this.toHHMMSS(this.ttb() ?? 0));
  /** Widest time line (caption at 0.6 em, a 0.4 em gap, the time; digits as 8) in em, for the fit-to-width size. */
  protected readonly timesEm = computed(() => 0.6 * textWidthEm('TTL') + 0.4 +
    Math.max(textWidthEm(this.ttlText().replace(/\d/g, '8'), 'bold'), textWidthEm(this.ttbText().replace(/\d/g, '8'), 'bold')));
  /** Over the start line: distance to the line is negative. */
  protected readonly overLine = computed(() => (this.dts() ?? 0) < 0);
  /** Named line in use, shown as a pill (not for the default line). */
  protected readonly currentLineName = computed(() => this.startLineName() ?? '');
  protected portBiasValue = signal<string>('');
  protected lineLengthValue = signal<string>('');
  protected stbBiasValue = signal<string>('');
  protected mode = signal<number>(0);
  private readonly normalizedConfig = signal<IWidgetSvcConfig>(WidgetRacerLineComponent.DEFAULT_CONFIG);
  private get pathsRecord(): Record<string, IWidgetPath> {
    return ((this.runtime.options() ?? WidgetRacerLineComponent.DEFAULT_CONFIG).paths as Record<string, IWidgetPath> | undefined) ?? {};
  }

  constructor() {
    // Theme/palette effect
    effect(() => {
      const cfg = this.runtime.options() ?? WidgetRacerLineComponent.DEFAULT_CONFIG;
      const theme = this.theme();
      if (!theme) return;
      untracked(() => {
        const palette = getColors(cfg.color ?? 'contrast', theme);
        this.labelColor.set(palette.dim);
        this.valueColor = palette.color;
        this.updateDtsColor();
        // Length and bias texts follow config changes (e.g. decimals) without waiting for new data.
        this.setLenBias();
      });
    });

    // Observe dtsPath
    effect(() => {
      const pathCfg = this.pathsRecord['dtsPath'];
      if (!pathCfg?.path) return;
      untracked(() => this.streams.observe('dtsPath', pkt => {
        this.dts.set(pkt?.data?.value ?? null);
        this.updateDtsColor();
      }));
    });

    // Observe lineLengthPath
    effect(() => {
      const pathCfg = this.pathsRecord['lineLengthPath'];
      if (!pathCfg?.path) return;
      untracked(() => this.streams.observe('lineLengthPath', pkt => {
        this.lengthValue = pkt?.data?.value ?? null;
        this.setLenBias();
      }));
    });

    // Observe lineBiasPath
    effect(() => {
      const pathCfg = this.pathsRecord['lineBiasPath'];
      if (!pathCfg?.path) return;
      untracked(() => this.streams.observe('lineBiasPath', pkt => {
        this.biasValue = pkt?.data?.value ?? null;
        this.setLenBias();
      }));
    });

    // Observe Start Line Name
    effect(() => {
      const pathCfg = this.pathsRecord['startLineNamePath'];
      if (!pathCfg?.path) return;
      untracked(() => this.streams.observe('startLineNamePath', pkt => {
        this.startLineName.set(pkt?.data?.value ?? null);
        const index = this.lines().indexOf(this.startLineName() ?? '');
        this.displayLineIndex.set(index >= 0 ? index : 0);
      }));
    });

    // Observe lines
    effect(() => {
      const pathCfg = this.pathsRecord['linesPath'];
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
      const path = this.pathsRecord['ttlPath']?.path;
      if (!path) {
        return;
      }
      untracked(() => this.streams.observe('ttlPath', pkt => {
        this.ttl.set(pkt?.data?.value ?? null);
      }));
    });

    // Stream: TTB
    effect(() => {
      const path = this.pathsRecord['ttbPath']?.path;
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
  private toHHMMSS(totalSeconds: number): string {
    if (totalSeconds == null || isNaN(totalSeconds)) return '-:--';
    const negative = totalSeconds < 0;
    if (negative) totalSeconds = -totalSeconds;
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = Math.floor(totalSeconds % 60);
    const sign = negative ? '-' : '';
    if (hours === 0)
      return `${sign}${minutes.toString().padStart(1, '0')}:${seconds.toString().padStart(2, '0')}`;
    return `${sign}${hours.toString().padStart(1, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  }

  private setLenBias(): void {
    const cfg = this.runtime.options() ?? WidgetRacerLineComponent.DEFAULT_CONFIG;
    const lineLengthCfg = this.pathsRecord['lineLengthPath'];
    const lineBiasCfg = this.pathsRecord['lineBiasPath'];
    if (lineLengthCfg?.path && this.lengthValue != null) {
      let unit = lineLengthCfg.convertUnitTo;
      if (unit === 'feet') unit = '′';
      this.lineLengthValue.set(`${this.applyDecorations(this.lengthValue.toFixed(cfg.numDecimal ?? 0))}${unit ?? ''}`);
    }
    if (lineBiasCfg?.path && this.biasValue != null) {
      let unit = lineBiasCfg.convertUnitTo;
      if (unit === 'feet') unit = '′';
      if (this.biasValue < 0) {
        this.portBiasValue.set('+' + (-this.biasValue).toFixed(cfg.numDecimal ?? 0) + (unit ?? ''));
        this.stbBiasValue.set(this.biasValue.toFixed(cfg.numDecimal ?? 0) + (unit ?? ''));
      } else {
        this.portBiasValue.set((-this.biasValue).toFixed(cfg.numDecimal ?? 0) + (unit ?? ''));
        this.stbBiasValue.set('+' + this.biasValue.toFixed(cfg.numDecimal ?? 0) + (unit ?? ''));
      }
    }
  }

  private applyDecorations(txt: string): string {
    switch (this.pathsRecord['dtsPath']?.convertUnitTo) {
      case 'percent':
      case 'percentraw':
        return txt + '%';
      default:
        return txt;
    }
  }

  private updateDtsColor(): void {
    const theme = this.theme(); const cfg = this.runtime.options() ?? WidgetRacerLineComponent.DEFAULT_CONFIG;
    if (!theme) return;
    const dts = this.dts();
    if (cfg.ignoreZones) {
      if (!dts) this.dtsColor.set(this.valueColor);
      else if (dts < 0) this.dtsColor.set(theme.zoneAlarm);
      else if (dts < 10) this.dtsColor.set(theme.zoneWarn);
      else if (dts < 20) this.dtsColor.set(theme.zoneAlert);
      else this.dtsColor.set(this.valueColor);
    } else {
      // Placeholder for potential state-driven colors (legacy used path states)
      this.dtsColor.set(this.valueColor);
    }
  }

  private beep(frequency = 440, duration = 100) {
    if (!this.runtime.options()?.playBeeps) return;
    const AudioCtx = (window.AudioContext || (window as typeof window & { webkitAudioContext: typeof AudioContext }).webkitAudioContext);
    const audioCtx = new AudioCtx();
    const oscillator = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();
    oscillator.connect(gainNode);
    gainNode.connect(audioCtx.destination);
    oscillator.type = 'sine';
    oscillator.frequency.value = frequency;
    gainNode.gain.value = 0.1;
    oscillator.start();
    oscillator.stop(audioCtx.currentTime + duration / 1000);
  }
}
