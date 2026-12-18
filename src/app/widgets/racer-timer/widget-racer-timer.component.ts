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
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {FormsModule} from '@angular/forms';
import { readingWidthEm } from '../../core/utils/widget-text.util';
import { controlColors } from '../../widget-kit/controls/control-colors';
import { formatClock, playBeep, RACER_ERROR_LABEL } from '../../widget-kit/racing/racing';
import { UserActivationService } from '../../core/services/user-activation.service';
import { WidgetLayoutComponent } from '../../widget-kit/layout/widget-layout/widget-layout.component';

@Component({
  selector: 'widget-racer-timer',
  templateUrl: './widget-racer-timer.component.html',
  styleUrls: ['./widget-racer-timer.component.scss'],
  imports: [FormsModule, WidgetLayoutComponent]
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
  private readonly activation = inject(UserActivationService);
  private readonly streams = inject(WidgetStreamsDirective);
  private readonly signalk = inject(SignalkRequestsService);
  private readonly destroyRef = inject(DestroyRef);

  // Signals
  protected mode = signal<number>(1); // mimic legacy mode state machine
  private readonly tts = signal<number | null>(null);
  /** Distance to the start line, used for OCS. */
  private readonly dtsValue = signal<number | null>(null);
  private readonly normalizedConfig = computed<IWidgetSvcConfig>(() => this.runtime.options() ?? WidgetRacerTimerComponent.DEFAULT_CONFIG);
  /** Name of the widget's colour. */
  protected readonly colorRole = computed(() => this.normalizedConfig().color ?? 'contrast');
  private readonly palette = computed(() => controlColors(this.colorRole(), this.theme()));
  /**
   * Reading colour: widget colour, then Alert under 60 s, Warn under 10 s, Alarm when over the
   * line; and OCS: over the start line (distance to the line negative) in the final seconds or at the start.
   */
  private readonly readingState = computed(() => {
    const theme = this.theme();
    const color = this.palette().color;
    if (!theme) return { color, ocs: false };
    const tts = this.tts();
    const overLine = (this.dtsValue() ?? 0) < 0;
    if (tts === 0 && overLine) return { color: theme.zoneAlarm, ocs: true };
    if (this.normalizedConfig().ignoreZones && tts) {
      if (tts < 10) return { color: overLine ? theme.zoneAlarm : theme.zoneWarn, ocs: overLine };
      if (tts < 60) return { color: theme.zoneAlert, ocs: false };
    }
    return { color, ocs: false };
  });
  protected readonly valueStateColor = computed(() => this.readingState().color);
  protected readonly ocs = computed(() => this.readingState().ocs);
  protected readonly displayName = computed(() => this.normalizedConfig().displayName || 'TTS');
  protected readonly valueText = computed(() => formatClock(this.tts() ?? 0));
  /** Countdown width in em (digits measured as 8, so the size doesn't jump), for the fit-to-width size. */
  protected readonly readingEm = computed(() => readingWidthEm(this.valueText(), 'bold'));
  protected startAtTime = signal<string>('00:00:00');
  protected startAtTimeEdit = model<string>('');

  constructor() {

    // Stream: TTS
    effect(() => {
      const cfg = this.normalizedConfig();
      const paths = cfg.paths as IPathArray | undefined;
      const path = paths?.['ttsPath']?.path;
      if (!path) return;
      untracked(() => this.streams.observe('ttsPath', pkt => {
        const lastTts = this.tts();
        this.tts.set(pkt?.data?.value ?? null);
        this.updateMode();
        const current = this.tts();
        if (this.shouldBeep(lastTts, current)) this.beepForValue(current!);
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
        this.dtsValue.set(pkt?.data?.value ?? null);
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
    this.signalk.putRequest('navigation.racing.setStartTime', { command }, this.id(), RACER_ERROR_LABEL);
    if (command === 'start') this.mode.set(0);
    if (command === 'reset') { this.startAtTime.set('HH:MM:SS'); this.mode.set(1); }
  }

  public adjustStartTime(delta: number): void {
    this.signalk.putRequest('navigation.racing.setStartTime', { command: 'adjust', delta }, this.id(), RACER_ERROR_LABEL);
  }

  public setStartTime(): void {
    const now = new Date();
    const parts = this.startAtTimeEdit().split(':').map(Number);
    const hours = parts[0]; const minutes = parts[1]; const seconds = parts.length >= 3 ? parts[2] : 0;
    const date = new Date(now); date.setHours(hours, minutes, seconds, 0); if (date <= now) date.setDate(date.getDate() + 1);
    this.mode.set(0);
    this.signalk.putRequest('navigation.racing.setStartTime', { command: 'set', startTime: date.toISOString() }, this.id(), RACER_ERROR_LABEL);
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

  /** Shows the running-timer keys when the countdown ends or runs; only on TTS updates, so other
   *  updates (distance to line, theme) never pull the user out of the view they are using. */
  private updateMode() {
    if (this.tts() === 0) this.mode.set(2);
    else if (this.mode() === 1 && this.isStartTimerRunning()) this.mode.set(2);
  }

  private beep(frequency = 440, duration = 100) {
    if (this.runtime.options()?.playBeeps) playBeep(frequency, duration, this.activation);
  }
}
