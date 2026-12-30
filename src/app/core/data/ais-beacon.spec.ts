import { describe, expect, it } from 'vitest';
import { aisBeacon } from './ais-beacon';

describe('aisBeacon', () => {
  it.each([['970123456', 'sart'], ['972123456', 'mob'], ['974123456', 'epirb'], ['316000001', null], ['', null]])('says that %s is %s', (mmsi, beacon) => {
    expect(aisBeacon(mmsi)).toBe(beacon);
  });
});
