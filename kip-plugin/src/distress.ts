import type { ServerAPI } from '@signalk/server-api';

/** What a node of Signal K's data holds beside the nodes under it. */
const NODE_KEYS = new Set(['value', 'values', 'meta', '$source', 'timestamp', 'pgn', 'sentence']);

/**
 * Whether a vessel or a beacon is in distress: Signal K has an active emergency about it, acknowledged or not. The emergency is
 * raised for the vessel itself, or for our boat with the vessel's MMSI in its path, as some plugins do for a beacon.
 *
 * The only place of the plugin that knows how Signal K tells an emergency.
 *
 * @param server The Signal K server.
 * @param context The vessel, such as `vessels.urn:mrn:imo:mmsi:316000001`.
 * @example isInDistress(server, context)
 */
export function isInDistress(server: Pick<ServerAPI, 'getPath' | 'getSelfPath'>, context: string): boolean {
  if (hasEmergency(server.getPath(`${context}.notifications`))) return true;
  const mmsi = /:(\d{9})$/.exec(context)?.[1];
  return mmsi !== undefined && hasEmergency(server.getSelfPath('notifications'), mmsi);
}

/** Whether a node, or one under it, is an active emergency; with `mmsi`, only from the node named by it down: `972123456`, or a URN that ends with it. */
function hasEmergency(node: unknown, mmsi?: string): boolean {
  if (typeof node !== 'object' || node === null) return false;
  if (mmsi === undefined && (node as { value?: { state?: unknown } | null }).value?.state === 'emergency') return true;
  const names = (key: string): boolean => key === mmsi || key.endsWith(`:${mmsi}`);
  return Object.entries(node).some(([key, child]) => !NODE_KEYS.has(key) && hasEmergency(child, names(key) ? undefined : mmsi));
}
