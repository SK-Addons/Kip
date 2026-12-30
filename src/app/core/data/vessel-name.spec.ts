import { describe, expect, it } from 'vitest';
import type { AisTrack } from './ais-processing.service';
import { vesselName } from './vessel-name';

describe('vesselName', () => {
  const context = 'vessels.urn:mrn:imo:mmsi:244190000';

  it('gives the AIS name, else the MMSI, else what the context says', () => {
    const target = { context, name: 'Blue Heron' } as AisTrack;
    expect(vesselName(context, [target])).toBe('Blue Heron');
    expect(vesselName(context, [{ ...target, name: ' ' }])).toBe('MMSI 244 190 000');
    expect(vesselName(context, [])).toBe('MMSI 244 190 000');
    expect(vesselName('vessels.urn:mrn:signalk:uuid:1234', [])).toBe('urn:mrn:signalk:uuid:1234');
  });
});
