const MINUTE_MS = 60_000;

/**
 * How long ago, in whole minutes, hours or days: KIP's one way to say how old stale data is.
 *
 * @param elapsedMs Time elapsed, in ms.
 * @returns "just now", "14 min ago", "3 h ago" or "2 d ago".
 * @example `No data · ${formatStaleAge(Date.now() - lastUpdate.getTime())}`
 */
export function formatStaleAge(elapsedMs: number): string {
  const minutes = Math.floor(Math.max(0, elapsedMs) / MINUTE_MS);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.floor(hours / 24)} d ago`;
}
