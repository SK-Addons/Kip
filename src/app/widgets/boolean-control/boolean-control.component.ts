import { Component, OnDestroy, computed, input, output, signal } from '@angular/core';
import type { IDynamicControl } from '../../core/interfaces/widgets-interface';
import type { ITheme } from '../../core/services/app-service';
import { createSwipeGuard } from '../../core/utils/pointer-swipe-guard.util';
import { getColors } from '../../core/utils/themeColors.utils';

/** Control types used by the switch panel configuration. */
export const BOOLEAN_CONTROL_TOGGLE = '1';
export const BOOLEAN_CONTROL_BUTTON = '2';
export const BOOLEAN_CONTROL_LIGHT = '3';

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
})
export class BooleanControlComponent implements OnDestroy {
  public readonly control = input.required<IDynamicControl>();
  public readonly theme = input<ITheme | null>(null);
  /** Emits the control with its requested value (toggle / button). */
  public readonly toggleClick = output<IDynamicControl>();

  protected readonly pressed = signal(false);
  private readonly swipeGuard = createSwipeGuard({ threshold: SWIPE_THRESHOLD });
  private repeatTimer: ReturnType<typeof setInterval> | null = null;
  private pressStart: { x: number; y: number } | null = null;

  protected readonly type = computed(() => this.control().type);
  protected readonly isOn = computed(() => Boolean(this.control().value));

  /** Control colour from the KIP theme palette. */
  protected readonly color = computed(() => {
    const theme = this.theme();
    return theme ? getColors(this.control().color ?? 'contrast', theme).color : 'var(--kip-contrast-color)';
  });
  /** Push button at rest: the control's dim shade, as in KIP. */
  protected readonly dimColor = computed(() => {
    const theme = this.theme();
    return theme ? getColors(this.control().color ?? 'contrast', theme).dim : 'var(--kip-contrast-dim-color)';
  });
  /** Pressed button label, as in KIP: the card colour on 'contrast', the contrast colour on the other colours. */
  protected readonly pressedLabelColor = computed(() => (this.control().color ?? 'contrast') === 'contrast'
    ? 'var(--kip-widget-card-background-color)'
    : 'var(--kip-contrast-color)');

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
    this.emit(!this.isOn());
  }

  // --- momentary button: "pressed" while held, repeated -----------------

  protected onButtonPointerDown(event: PointerEvent): void {
    this.pressStart = { x: event.clientX, y: event.clientY };
    (event.currentTarget as Element | null)?.setPointerCapture?.(event.pointerId);
    this.press();
  }

  protected onButtonPointerMove(event: PointerEvent): void {
    if (!this.pressed() || !this.pressStart) return;
    const moved = Math.max(Math.abs(event.clientX - this.pressStart.x), Math.abs(event.clientY - this.pressStart.y));
    if (moved > SWIPE_THRESHOLD) this.release();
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
    this.pressStart = null;
    this.clearRepeat();
  }

  private emit(value: boolean): void {
    this.toggleClick.emit({ ...this.control(), value });
  }

  private clearRepeat(): void {
    if (this.repeatTimer !== null) {
      clearInterval(this.repeatTimer);
      this.repeatTimer = null;
    }
  }
}
