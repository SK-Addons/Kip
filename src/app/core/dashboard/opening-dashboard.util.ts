import type { Dashboard } from './dashboard.service';

/**
 * Whether an address shows a dashboard, alone or next to the Chartplotter.
 *
 * @param path The address in KIP: the router's, or Angular's `Location.path()` before the router reads it.
 * @returns True also for KIP's address alone, which opens the first dashboard.
 * @example isDashboardAddress('/chartplotter/0') // true
 */
export function isDashboardAddress(path: string): boolean {
  return ['', 'dashboard', 'chartplotter'].includes(segmentsOf(path)[0]);
}

/**
 * The dashboard an address opens, before the router reads it. It follows `splitShellGuard`: a dashboard that does not
 * exist gives the first one.
 *
 * @param path The address in KIP, as Angular's `Location.path()` gives it.
 * @param dashboards The user's dashboards.
 * @returns The dashboard; undefined when the address opens another page, or there is no dashboard.
 * @example openingDashboard('/dashboard/2', dashboards) // the third one
 */
export function openingDashboard(path: string, dashboards: readonly Dashboard[]): Dashboard | undefined {
  if (!isDashboardAddress(path)) return undefined;
  return dashboards[Number(segmentsOf(path)[1])] ?? dashboards[0];
}

function segmentsOf(path: string): string[] {
  return path.replace(/^\//, '').split(/[/?#]/);
}
