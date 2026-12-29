import { Component, OnDestroy, computed, input, output, signal } from '@angular/core';
import type { ITheme } from '../../../core/theme/theme.service';
import { createSwipeGuard } from '../../../core/input/pointer-swipe-guard.util';
import { StaleReadingDirective } from '../../stale/stale-reading.directive';
import { controlColors } from '../control-colors';

/** A control as it is shown: what the user set, and its reading. */
export interface BooleanControl {
  label: string;
  type: 'toggle' | 'push' | 'indicator';
  /** Name of its theme colour. */
  color: string;
  /** On or off; null or undefined without a reading. */
  value?: boolean | null;
  /** The reading is stale: its last value is under the stale mask, and the label stays readable. */
  stale?: boolean;
}

/** Momentary buttons re-send "pressed" at this interval while held. */
const MOMENTARY_REPEAT_MS = 100;
/** Movement (px) after which a press is treated as a swipe. */
const SWIPE_THRESHOLD = 30;

/**
 * One switch panel row: label plus a toggle switch, a momentary push button or a
 * read-only indicator light. Swipes are ignored so dashboard navigation gestures
 * never operate a control.
 */
@Component({
  selector: 'boolean-control',
  templateUrl: './boolean-control.component.html',
  styleUrl: './boolean-control.component.scss',
  imports: [StaleReadingDirective],
})
export class BooleanControlComponent implements OnDestroy {
  public readonly control = input.required<BooleanControl>();
  public readonly theme = input<ITheme | null>(null);
  /** The value the user asks for (toggle, push). */
  public readonly toggleClick = output<boolean>();

  protected readonly pressed = signal(false);
  private readonly swipeGuard = createSwipeGuard({ threshold: SWIPE_THRESHOLD });
  private repeatTimer: ReturnType<typeof setInterval> | null = null;

  protected readonly type = computed(() => this.control().type);
  protected readonly isOn = computed(() => Boolean(this.control().value));
  /** No reading (null, or none yet): the light shows '--', the toggle stays off and looks disabled. */
  protected readonly hasReading = computed(() => this.control().value != null);

  /** Control colours from the KIP theme palette. */
  protected readonly colors = computed(() => controlColors(this.control().color, this.theme()));

  // --- toggle: flips on a tap, ignores swipes ----------------------------

  protected onTogglePointerDown(event: PointerEvent): void {
    this.swipeGuard.onPointerDown(event);
  }

  protected onTogglePointerMove(event: PointerEvent): void {
    this.swipeGuard.onPointerMove(event);
  }

  protected onTogglePointerUp(event: PointerEvent): void {
    if (!this.swipeGuard.onPointerUp(event)) return;
    this.emit(!this.isOn());
  }

  protected onTogglePointerCancel(event: PointerEvent): void {
    this.swipeGuard.onPointerCancel(event);
  }

  protected onToggleKey(event: Event): void {
    event.preventDefault();
    // A held key repeats: flip once per press.
    if ((event as KeyboardEvent).repeat) return;
    this.emit(!this.isOn());
  }

  // --- momentary button: "pressed" while held, repeated -----------------

  protected onButtonPointerDown(event: PointerEvent): void {
    this.swipeGuard.onPointerDown(event);
    this.press();
  }

  /** A swipe lets go of the button at once, so dashboard gestures never hold it pressed. */
  protected onButtonPointerMove(event: PointerEvent): void {
    if (this.pressed() && this.swipeGuard.onPointerMove(event)) this.release();
  }

  protected onButtonPointerEnd(): void {
    this.release();
  }

  protected onButtonKeyDown(event: Event): void {
    event.preventDefault();
    if (!this.pressed()) this.press();
  }

  protected onButtonKeyUp(): void {
    this.release();
  }

  ngOnDestroy(): void {
    this.clearRepeat();
  }

  private press(): void {
    this.clearRepeat();
    this.pressed.set(true);
    this.emit(true);
    this.repeatTimer = setInterval(() => this.emit(true), MOMENTARY_REPEAT_MS);
  }

  private release(): void {
    this.pressed.set(false);
    this.swipeGuard.onPointerCancel();
    this.clearRepeat();
  }

  private emit(value: boolean): void {
    this.toggleClick.emit(value);
  }

  private clearRepeat(): void {
    if (this.repeatTimer !== null) {
      clearInterval(this.repeatTimer);
      this.repeatTimer = null;
    }
  }
}
