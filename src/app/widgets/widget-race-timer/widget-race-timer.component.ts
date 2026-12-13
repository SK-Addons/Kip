import { Component, OnDestroy, inject, effect, signal, computed, input, DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';
import { TimersService } from '../../core/services/timers.service';
import { States } from '../../core/interfaces/signalk-interfaces';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import { ITheme } from '../../core/services/app-service';
import { getColors } from '../../core/utils/themeColors.utils';
import { textWidthEm } from '../../core/utils/widget-text.util';

@Component({
  selector: 'widget-racetimer',
  templateUrl: './widget-race-timer.component.html',
  styleUrls: ['./widget-race-timer.component.scss']
})
export class WidgetRaceTimerComponent implements OnDestroy {
  // Functional inputs
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  // Host2 runtime (for config + timers not path-driven)
  protected readonly runtime = inject(WidgetRuntimeDirective);
  private readonly timers = inject(TimersService);
  private readonly destroyRef = inject(DestroyRef);
  /** Active subscription to the shared race timer; replaced on re-arm, torn down on destroy. */
  private timerSub?: Subscription;

  // Static config
  public static readonly DEFAULT_CONFIG: IWidgetSvcConfig = {
    timerLength: -300,
    color: 'contrast',
    playBeeps: true
  };

  private readonly dataValue = signal<number | null>(null);
  private readonly zoneState = signal<States | null>(null);
  /** Alternates every 500 ms in the final seconds (Alarm), flashing the tile. */
  protected readonly flashOn = signal(false);
  private flashInterval: ReturnType<typeof setInterval> | null = null;
  public timerRunning = signal<boolean>(false);
  private readonly timeName = 'race';

  /** Countdown width in em (digits measured as 8, so the size doesn't jump), for the fit-to-width size. */
  protected readonly readingEm = computed(() => textWidthEm(this.valueText().replace(/\d/g, '8'), 'bold'));
  /** m:ss, with a minus sign while counting down to the start. */
  protected readonly valueText = computed(() => {
    const value = this.dataValue();
    if (value == null) return '--';
    const v = Math.abs(value);
    const text = `${Math.floor(v / 60)}:${('0' + Math.floor(v % 60)).slice(-2)}`;
    return value < 0 ? `-${text}` : text;
  });
  protected readonly accentColor = computed(() => {
    const theme = this.theme();
    return theme ? getColors(this.runtime.options()?.color ?? 'contrast', theme).color : 'var(--kip-contrast-color)';
  });
  protected readonly isWarn = computed(() => this.zoneState() === States.Warn);
  protected readonly isAlarm = computed(() => this.zoneState() === States.Alarm);

  constructor() {
    // Timer subscription effect
    effect(() => {
      const cfg = this.runtime.options();
      if (!cfg) return;
      // ensure timer instance exists
      this.ensureTimer(cfg.timerLength ?? -300);
    });
  }

  private ensureTimer(initial: number) {
    // The race timer is a shared singleton subject, so re-arming (config effect / reset) would
    // otherwise stack a new subscription on top of the old ones. Tear down any previous
    // subscription first, and bind the new one to the widget lifecycle so it cannot outlive the
    // widget (the callback updates the readout and emits beeps).
    this.timerSub?.unsubscribe();
    const obs = this.timers.createTimer(this.timeName, initial, 1000);
    this.timerSub = obs.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(newValue => {
      this.dataValue.set(newValue);
      this.timerRunning.set(this.timers.isRunning(this.timeName));
      // zone & beeps
      if (newValue > 0) {
        this.zoneState.set(States.Normal);
      } else if (newValue === 0) {
        this.zoneState.set(States.Normal); this.beep(500, 2000);
      } else if (newValue > -10) {
        this.zoneState.set(States.Alarm); this.beep(450, 100);
      } else if (newValue >= -29) {
        this.zoneState.set(States.Warn);
      } else if (newValue === -30) {
        this.zoneState.set(States.Warn); this.beep(400, 200);
      } else {
        this.zoneState.set(States.Normal);
      }
      // flashing logic
      if (this.zoneState() === States.Alarm && !this.flashInterval) {
        this.flashInterval = setInterval(() => this.flashOn.update(on => !on), 500);
      } else if (this.zoneState() !== States.Alarm && this.flashInterval) {
        clearInterval(this.flashInterval); this.flashInterval = null; this.flashOn.set(false);
      }
    });
  }

  public startTimer() {
    this.timers.startTimer(this.timeName);
    this.timerRunning.set(true);
  }

  public resetTimer() {
    this.timers.deleteTimer(this.timeName);
    this.timerRunning.set(false);
    const cfg = this.runtime.options();
    this.ensureTimer(cfg?.timerLength ?? -300);
  }

  public pauseTimer() {
    this.timers.stopTimer(this.timeName);
    this.timerRunning.set(false);
  }

  public roundToMin() {
    const value = this.dataValue();
    if (value == null) return;
    const v = value < 0 ? -value : value;
    const seconds = v % 60;
    if (value > 0) {
      this.timers.setTimer(this.timeName, value + (seconds > 30 ? (60 - seconds) : -seconds));
    } else {
      this.timers.setTimer(this.timeName, value + (seconds > 30 ? -(60 - seconds) : seconds));
    }
  }

  public addTime(amount: number) {
    const value = this.dataValue();
    if (value != null) this.timers.setTimer(this.timeName, value + amount);
  }

  public removeTime(amount: number) {
    const value = this.dataValue();
    if (value != null) this.timers.setTimer(this.timeName, value - amount);
  }

  protected beep(frequency = 440, duration = 100) {
    if (this.runtime.options()?.playBeeps) {
      const audioCtx = new (window.AudioContext || (window as typeof window & { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
      const oscillator = audioCtx.createOscillator();
      const gainNode = audioCtx.createGain();

      oscillator.connect(gainNode);
      gainNode.connect(audioCtx.destination);

      oscillator.type = 'sine';
      oscillator.frequency.value = frequency; // Hz
      gainNode.gain.value = 0.1; // volume

      oscillator.start();
      oscillator.stop(audioCtx.currentTime + duration / 1000);
    }
  }

  ngOnDestroy() {
    if (this.flashInterval) { clearInterval(this.flashInterval); this.flashInterval = null; }
  }
}
