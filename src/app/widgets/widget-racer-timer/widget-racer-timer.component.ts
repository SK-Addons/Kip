import {
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
  untracked
} from '@angular/core';
import {WidgetRuntimeDirective} from '../../core/directives/widget-runtime.directive';
import {WidgetStreamsDirective} from '../../core/directives/widget-streams.directive';
import type {IPathArray, IWidgetSvcConfig} from '../../core/interfaces/widgets-interface';
import {ITheme} from '../../core/services/app-service';
import {SignalkRequestsService} from '../../core/services/signalk-requests.service';
import {DashboardService} from '../../core/services/dashboard.service';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {getColors} from '../../core/utils/themeColors.utils';
import {FormsModule} from '@angular/forms';
import { textWidthEm } from '../../core/utils/widget-text.util';
import { WidgetTitleComponent } from '../../core/components/widget-title/widget-title.component';

@Component({
  selector: 'widget-racer-timer',
  templateUrl: './widget-racer-timer.component.html',
  styleUrls: ['./widget-racer-timer.component.scss'],
  imports: [FormsModule, WidgetTitleComponent]
})
export class WidgetRacerTimerComponent {
  // Functional inputs
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  // Static config
  public static readonly DEFAULT_CONFIG: IWidgetSvcConfig = {
    supportAutomaticHistoricalSeries: false,
    displayName: 'TTS',
    nextDashboard: 0,
    playBeeps: true,
    filterSelfPaths: true,
    paths: {
      ttsPath: { description: 'Time to the Start in seconds', path: 'self.navigation.racing.timeToStart', source: 'default', pathType: 'number', pathRequired: false, isPathConfigurable: false, convertUnitTo: 's', showConvertUnitTo: false, showPathSkUnitsFilter: false, pathSkUnitsFilter: 's', sampleTime: 500 },
      startTimePath: { description: 'Time of the start', path: 'self.navigation.racing.startTime', source: 'default', pathType: 'Date', pathRequired: false, isPathConfigurable: false, sampleTime: 500 },
      dtsPath: { description: 'Distance to Start Line path, used to determine OCS', path: 'self.navigation.racing.distanceStartline', source: 'default', pathType: 'number', pathRequired: false, isPathConfigurable: false, convertUnitTo: 'm', showPathSkUnitsFilter: false, pathSkUnitsFilter: 'm', sampleTime: 500 }
    },
    color: 'contrast',
    enableTimeout: false,
    dataTimeout: 5,
    ignoreZones: true
  };

  // Injected directives/services
  protected readonly runtime = inject(WidgetRuntimeDirective);
  private readonly streams = inject(WidgetStreamsDirective);
  private readonly signalk = inject(SignalkRequestsService);
  protected readonly dashboard = inject(DashboardService);
  private readonly destroyRef = inject(DestroyRef);

  // Signals
  protected labelColor = signal<string>('');
  protected mode = signal<number>(1); // mimic legacy mode state machine
  private readonly tts = signal<number | null>(null);
  private dtsValue: number | null = null;
  private valueColor = '';
  /** Reading colour: widget colour, then Alert under 60 s, Warn under 10 s, Alarm when over the line. */
  protected readonly valueStateColor = signal('');
  /** Over the start line (distance to the line negative) in the final seconds or at the start. */
  protected readonly ocs = signal(false);
  protected readonly displayName = computed(() => this.normalizedConfig().displayName || 'TTS');
  protected readonly valueText = computed(() => this.toHHMMSS(this.tts() ?? 0));
  /** Countdown width in em (digits measured as 8, so the size doesn't jump), for the fit-to-width size. */
  protected readonly readingEm = computed(() => textWidthEm(this.valueText().replace(/\d/g, '8'), 'bold'));
  protected startAtTime = signal<string>('00:00:00');
  protected startAtTimeEdit = model<string>('');
  private readonly normalizedConfig = computed<IWidgetSvcConfig>(() => this.runtime.options() ?? WidgetRacerTimerComponent.DEFAULT_CONFIG);

  constructor() {
    // Theme / palette effect
    effect(() => {
      const cfg = this.normalizedConfig();
      const theme = this.theme();
      if (!theme) return;
      untracked(() => {
        const palette = getColors(cfg.color ?? 'contrast', theme);
        this.labelColor.set(palette.dim);
        this.valueColor = palette.color;
        this.updateValueColor();
      });
    });

    // Stream: TTS
    effect(() => {
      const cfg = this.normalizedConfig();
      const paths = cfg.paths as IPathArray | undefined;
      const path = paths?.['ttsPath']?.path;
      if (!path) return;
      untracked(() => this.streams.observe('ttsPath', pkt => {
        const lastTts = this.tts();
        this.tts.set(pkt?.data?.value ?? null);
        this.updateValueColor();
        this.updateMode();
        const current = this.tts();
        if (this.shouldBeep(lastTts, current)) this.beepForValue(current!);
        if ((cfg.nextDashboard ?? -1) >= 0 && lastTts === 1 && current === 0 && (!this.dtsValue || this.dtsValue >= 0)) {
          // Navigation handled externally (legacy used router) – could inject Router if needed
        }
      }));
    });

    // Stream: start time
    effect(() => {
      const cfg = this.normalizedConfig();
      const paths = cfg.paths as IPathArray | undefined;
      const path = paths?.['startTimePath']?.path;
      if (!path) return;
      untracked(() => this.streams.observe('startTimePath', pkt => {
        const v = pkt?.data?.value as string | null;
        if (!v) {
          this.startAtTime.set('HH:MM:SS');
          this.startAtTimeEdit.set('HH:MM:SS');
          if (this.mode() === 2) this.mode.set(1);
        } else {
          const iso = new Date(v);
          this.startAtTimeEdit.set(iso.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
          this.startAtTime.set(this.startAtTimeEdit());
        }
      }));
    });

    // Stream: distance to start line
    effect(() => {
      const cfg = this.normalizedConfig();
      const paths = cfg.paths as IPathArray | undefined;
      const path = paths?.['dtsPath']?.path;
      if (!path) return;
      untracked(() => this.streams.observe('dtsPath', pkt => {
        this.dtsValue = pkt?.data?.value ?? null;
        this.updateValueColor();
      }));
    });

    // Request subscription (PUT feedback)
    this.signalk.subscribeRequest().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(result => {
      if (result.widgetUUID === this.id()) {
        if (result.statusCode === 200) this.beep(600, 20);
      }
    });
  }

  // Interaction methods (mapped from legacy)
  public toggleMode(): void {
    this.mode.update(v => (v + 1) % 5);
    const tts = this.tts();
    if (this.mode() === 1 && this.isStartTimerRunning()) this.mode.set(2);
    if (this.mode() === 2 && tts !== 0 && !this.isStartTimerRunning()) this.mode.set(3);
  }

  public sendStartTimerCommand(command: string): void {
    this.signalk.putRequest('navigation.racing.setStartTime', { command }, this.id());
    if (command === 'start') this.mode.set(0);
    if (command === 'reset') { this.startAtTime.set('HH:MM:SS'); this.mode.set(1); }
  }

  public adjustStartTime(delta: number): void {
    this.signalk.putRequest('navigation.racing.setStartTime', { command: 'adjust', delta }, this.id());
  }

  public setStartTime(): void {
    const now = new Date();
    const parts = this.startAtTimeEdit().split(':').map(Number);
    const hours = parts[0]; const minutes = parts[1]; const seconds = parts.length >= 3 ? parts[2] : 0;
    const date = new Date(now); date.setHours(hours, minutes, seconds, 0); if (date <= now) date.setDate(date.getDate() + 1);
    this.mode.set(0);
    this.signalk.putRequest('navigation.racing.setStartTime', { command: 'set', startTime: date.toISOString() }, this.id());
  }

  // Helpers
  private isStartTimerRunning(): boolean {
    return (this.tts() ?? 0) > 0 && this.startAtTime() !== null && this.startAtTime() !== 'HH:MM:SS';
  }

  private shouldBeep(lastVal: number | null, current: number | null): boolean {
    if (current == null) return false;
    if (this.startAtTime() === 'HH:MM:SS') return false;
    if (!this.runtime.options()?.playBeeps) return false;
    if (current === 0 && lastVal !== 0) return true;
    if (current < 10 && current >= 0) return true;
    if (current < 60 && current % 10 === 0) return true;
    return current % 60 === 0;
  }

  private beepForValue(v: number) {
    if (v === 0) this.beep(500, 1000);
    else if (v < 10) this.beep(450, 100);
    else if (v < 60 && v % 10 === 0) this.beep(400, 150);
    else if (v % 60 === 0) this.beep(350, 200);
  }

  private updateValueColor() {
    const theme = this.theme(); const cfg = this.normalizedConfig();
    if (!theme) return;
    const tts = this.tts();
    const overLine = (this.dtsValue ?? 0) < 0;
    let color = this.valueColor;
    let ocs = false;
    if (cfg.ignoreZones) {
      if (!tts) color = this.valueColor;
      else if (tts < 10) { color = overLine ? theme.zoneAlarm : theme.zoneWarn; ocs = overLine; }
      else if (tts < 60) color = theme.zoneAlert;
    }
    if (tts === 0 && overLine) { color = theme.zoneAlarm; ocs = true; }
    this.valueStateColor.set(color);
    this.ocs.set(ocs);
  }

  /** Shows the running-timer keys when the countdown ends or runs; only on TTS updates, so other
   *  updates (distance to line, theme) never pull the user out of the view they are using. */
  private updateMode() {
    if (this.tts() === 0) this.mode.set(2);
    else if (this.mode() === 1 && this.isStartTimerRunning()) this.mode.set(2);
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

  private beep(frequency = 440, duration = 100) {
    if (!this.runtime.options()?.playBeeps) return;
    const AudioCtx = (window.AudioContext || (window as typeof window & { webkitAudioContext: typeof AudioContext }).webkitAudioContext);
    const audioCtx = new AudioCtx();
    const oscillator = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();
    oscillator.connect(gainNode); gainNode.connect(audioCtx.destination);
    oscillator.type = 'sine'; oscillator.frequency.value = frequency; gainNode.gain.value = 0.1;
    oscillator.start(); oscillator.stop(audioCtx.currentTime + duration / 1000);
  }
}
