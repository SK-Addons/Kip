import type { AisTrack } from './ais-processing.service';

const MMSI = /urn:mrn:imo:mmsi:(\d+)$/;

/** An MMSI in groups of three digits, as it is read out. */
export function formatMmsi(mmsi: string): string {
  return mmsi.replace(/(\d{3})(?=\d)/g, '$1 ');
}

/** The MMSI in a Signal K context, if it has one. */
export function mmsiOf(context: string): string | null {
  return MMSI.exec(context)?.[1] ?? null;
}

/**
 * How KIP names another vessel: by its AIS name, else its MMSI, else its Signal K context.
 *
 * @param context The vessel's Signal K context.
 * @param targets What the AIS received.
 * @example vesselName('vessels.urn:mrn:imo:mmsi:244190000', []) // 'MMSI 244 190 000'
 */
export function vesselName(context: string, targets: readonly AisTrack[]): string {
  const name = targets.find(target => target.context === context)?.name?.trim();
  if (name) return name;
  const mmsi = mmsiOf(context);
  return mmsi ? `MMSI ${formatMmsi(mmsi)}` : context.replace(/^[^.]+\./, '');
}
