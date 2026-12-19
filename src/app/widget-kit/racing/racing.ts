/** Helpers shared by the racing widgets (Countdown Timer, Racer Timer, Racer Start Line). */

/** Start of the message shown when the server refuses a command of the racing widgets: a plugin handles them. */
export const RACER_ERROR_LABEL = 'Please check the Signalk-racer plugin installation/configuration. Error';

/**
 * A duration as a clock: m:ss under an hour, h:mm:ss from an hour, with a minus sign when
 * negative ('-:--' with no reading, or when not a number).
 *
 * @param totalSeconds Duration in seconds; fractions are dropped.
 */
export function formatClock(totalSeconds: number | null): string {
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
