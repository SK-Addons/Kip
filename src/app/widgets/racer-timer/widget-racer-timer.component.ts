import {
  Component,
  type Signal,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked
} from '@angular/core';
import { widgetConfig } from '../../widget-kit/runtime/widget-runtime.directive';
import {WidgetDataDirective} from '../../widget-kit/runtime/widget-data.directive';
import { liveValue } from '../../widget-kit/runtime/widget-reading';
import {ITheme} from '../../core/theme/theme.service';
import {SignalkRequestsService} from '../../core/signalk/signalk-requests.service';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {FormsModule} from '@angular/forms';
import { readingWidthEm } from '../../widget-kit/text/text.util';
import { StaleReadingDirective } from '../../widget-kit/stale/stale-reading.directive';
import { controlColors } from '../../widget-kit/controls/control-colors';
import { formatClock, RACER_ERROR_LABEL } from '../../widget-kit/racing/racing';
import { SoundService } from '../../core/platform/sound.service';
import { WidgetLayoutComponent } from '../../widget-kit/layout/layout.component';
import { DEFAULT_CONFIG, PATHS } from './widget-racer-timer.config';

/** Shown in place of a start time while there is none. */
const NO_START_TIME = 'HH:MM:SS';

@Component({
  selector: 'widget-racer-timer',
  templateUrl: './widget-racer-timer.component.html',
  styleUrls: ['./widget-racer-timer.component.scss'],
  imports: [FormsModule, WidgetLayoutComponent, StaleReadingDirective]
})
export class WidgetRacerTimerComponent {
  // Functional inputs
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  private readonly sound = inject(SoundService);
  private readonly streams = inject(WidgetDataDirective);
  private readonly signalk = inject(SignalkRequestsService);
  private readonly destroyRef = inject(DestroyRef);

  // Signals
  protected mode = signal<number>(1); // mimic legacy mode state machine
  /** Time to the start. The plugin sends it each second while it counts down, else when it changes only: at rest, it is never old. */
  private readonly tts = this.streams.reading<number>('ttsPath', () => this.isRunning());
  // Not counted either: the start time is a setting, sent when it changes only, and the distance is not shown.
  private readonly startTime = this.streams.reading<string>('startTimePath', () => false);
  /** Distance to the start line, used for OCS. */
  private readonly dts = this.streams.reading<number>('dtsPath', () => false);

  private readonly startTimeText = computed(() => {
    const time = this.startTime().value;
    return time ? new Date(time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : NO_START_TIME;
  });
  /** The start time as the server has it; none at once on a reset. */
  protected readonly startAtTime = linkedSignal(() => this.startTimeText());
  protected readonly startAtTimeEdit = linkedSignal(() => this.startTimeText());
  private readonly isRunning: Signal<boolean> = computed(() => (this.tts().value ?? 0) > 0 && this.startAtTime() !== NO_START_TIME);
  /** The countdown for the mask: at rest, it is not stale. */
  protected readonly runningTts = computed(() => (this.isRunning() ? this.tts() : null));
  /** The time to act on (colour, OCS, beeps, keys): none once a running countdown stops coming. */
  private readonly countdown = computed(() => (this.isRunning() ? liveValue(this.tts()) : this.tts().value));
  private lastCountdown: number | null = null;

  private readonly normalizedConfig = widgetConfig(DEFAULT_CONFIG, PATHS);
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
    const tts = this.countdown();
    const overLine = (liveValue(this.dts()) ?? 0) < 0;
    if (tts === 0 && overLine) return { color: theme.zoneAlarm, ocs: true };
    if (this.normalizedConfig().ignoreZones && tts) {
      if (tts < 10) return { color: overLine ? theme.zoneAlarm : theme.zoneWarn, ocs: overLine };
      if (tts < 60) return { color: theme.zoneAlert, ocs: false };
    }
    return { color, ocs: false };
  });
  protected readonly valueStateColor = computed(() => this.readingState().color);
  protected readonly ocs = computed(() => this.readingState().ocs);
  protected readonly title = computed(() => this.normalizedConfig().title || 'TTS');
  protected readonly valueText = computed(() => formatClock(this.tts().value));
  /** Countdown width in em (digits measured as 8, so the size doesn't jump), for the fit-to-width size. */
  protected readonly readingEm = computed(() => readingWidthEm(this.valueText(), 'bold'));

  constructor() {
    effect(() => {
      const current = this.countdown();
      untracked(() => {
        const last = this.lastCountdown;
        this.lastCountdown = current;
        this.updateMode(current);
        // The first value is not a tick: a dashboard opened after the start stays silent.
        if (last !== null && current !== null && this.shouldBeep(current)) this.beepForValue(current);
      });
    });

    // No start time any more: back to the keys that start the timer.
    effect(() => {
      this.countdown(); // it can come to 0, which shows the running-timer keys, with no start time
      if (this.startTimeText() !== NO_START_TIME) return;
      untracked(() => {
        if (this.mode() === 2) this.mode.set(1);
      });
    });

    // Request subscription (PUT feedback)
    this.signalk.subscribeRequest().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(result => {
      if (result.widgetUUID === this.id()) {
        if (result.statusCode === 200) this.beep(600, 20);
        // Refused: a reset took the start time off the screen, and the timer still has it.
        else if (result.statusCode !== 202) this.startAtTime.set(this.startTimeText());
      }
    });
  }

  // Interaction methods (mapped from legacy)
  public toggleMode(): void {
    this.mode.update(v => (v + 1) % 5);
    if (this.mode() === 1 && this.isRunning()) this.mode.set(2);
    if (this.mode() === 2 && this.tts().value !== 0 && !this.isRunning()) this.mode.set(3);
  }

  public sendStartTimerCommand(command: string): void {
    this.signalk.putRequest('navigation.racing.setStartTime', { command }, this.id(), RACER_ERROR_LABEL);
    if (command === 'start') this.mode.set(0);
    if (command === 'reset') { this.startAtTime.set(NO_START_TIME); this.mode.set(1); }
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
  private shouldBeep(current: number): boolean {
    if (this.startAtTime() === NO_START_TIME) return false;
    if (!this.normalizedConfig().playBeeps) return false;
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

  /** Shows the running-timer keys when the countdown ends or runs; only when the countdown changes, so other
   *  updates (distance to line, theme) never pull the user out of the view they are using. */
  private updateMode(countdown: number | null) {
    if (countdown === 0) this.mode.set(2);
    else if (countdown !== null && this.mode() === 1 && this.isRunning()) this.mode.set(2);
  }

  private beep(frequency = 440, duration = 100) {
    if (this.normalizedConfig().playBeeps) this.sound.beep(frequency, duration);
  }
}
