import { describe, expect, it } from 'vitest';
import { historyPoints } from './history-points.util';

describe('historyPoints', () => {
  it('gives the values with their time, and null where nothing was recorded', () => {
    expect(historyPoints({
      context: 'vessels.self',
      range: { from: '2026-02-16T00:00:00.000Z', to: '2026-02-16T00:03:00.000Z' },
      values: [{ path: 'navigation.speedOverGround', method: 'average' }],
      data: [
        ['2026-02-16T00:00:00.000Z', 0.5],
        ['2026-02-16T00:01:00.000Z', null],
        ['2026-02-16T00:02:00.000Z', 0]
      ]
    })).toEqual([
      { timestamp: Date.parse('2026-02-16T00:00:00.000Z'), value: 0.5 },
      { timestamp: Date.parse('2026-02-16T00:01:00.000Z'), value: null },
      { timestamp: Date.parse('2026-02-16T00:02:00.000Z'), value: 0 }
    ]);
  });

  it('gives nothing without a response', () => {
    expect(historyPoints(null)).toEqual([]);
  });
});
