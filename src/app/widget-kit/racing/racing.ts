/** Helpers shared by the racing widgets (Countdown Timer, Racer Timer, Racer Start Line). */

/** Start of the message shown when the server refuses a command of the racing widgets: a plugin handles them. */
export const RACER_ERROR_LABEL = 'Please check the Signalk-racer plugin installation/configuration. Error';

type AudioContextCtor = typeof AudioContext;

/** One audio context for every beep: browsers cap how many can be open at once. */
let audioCtx: AudioContext | null = null;

/**
 * Plays a short sine beep at 10% volume. The audio context is created on the first beep and
 * resumed if the browser suspended it; each beep gets its own oscillator.
 *
 * @param frequency Pitch in Hz.
 * @param durationMs Length in milliseconds.
 */
export function playBeep(frequency = 440, durationMs = 100): void {
  if (typeof window === 'undefined') return;
  if (!audioCtx) {
    const Ctor: AudioContextCtor | undefined = window.AudioContext
      ?? (window as typeof window & { webkitAudioContext?: AudioContextCtor }).webkitAudioContext;
    if (!Ctor) return;
    audioCtx = new Ctor();
  }
  const ctx = audioCtx;
  if (ctx.state === 'suspended') ctx.resume().catch(() => undefined);

  const oscillator = ctx.createOscillator();
  const gainNode = ctx.createGain();
  oscillator.connect(gainNode);
  gainNode.connect(ctx.destination);
  oscillator.type = 'sine';
  oscillator.frequency.value = frequency;
  gainNode.gain.value = 0.1;
  oscillator.onended = () => {
    oscillator.disconnect();
    gainNode.disconnect();
  };
  oscillator.start();
  oscillator.stop(ctx.currentTime + durationMs / 1000);
}

/**
 * A duration as a clock: m:ss under an hour, h:mm:ss from an hour, with a minus sign when
 * negative ('-:--' when not a number).
 *
 * @param totalSeconds Duration in seconds; fractions are dropped.
 */
export function formatClock(totalSeconds: number): string {
  if (totalSeconds == null || isNaN(totalSeconds)) return '-:--';
  const sign = totalSeconds < 0 ? '-' : '';
  const abs = Math.abs(totalSeconds);
  const hours = Math.floor(abs / 3600);
  const minutes = Math.floor((abs % 3600) / 60);
  const seconds = Math.floor(abs % 60).toString().padStart(2, '0');
  return hours === 0
    ? `${sign}${minutes}:${seconds}`
    : `${sign}${hours}:${minutes.toString().padStart(2, '0')}:${seconds}`;
}
