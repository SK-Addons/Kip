/** An AIS distress beacon: of a life raft (SART), of a person overboard, or of a vessel (EPIRB). */
export type TAisBeacon = 'sart' | 'mob' | 'epirb';

/** The first digits of the MMSI of each beacon. */
const PREFIXES: Readonly<Record<string, TAisBeacon>> = { 970: 'sart', 972: 'mob', 974: 'epirb' };

/**
 * Which distress beacon an MMSI is, for all that shows one: the AIS radar and the emergencies.
 *
 * @param mmsi The MMSI.
 * @returns The beacon; null for a vessel, or anything else.
 * @example aisBeacon('972123456') // 'mob'
 */
export function aisBeacon(mmsi: string): TAisBeacon | null {
  return PREFIXES[mmsi.slice(0, 3)] ?? null;
}
