import { describe, expect, it } from 'vitest';
import { flatOptions } from '../../core/widget/widget-options';
import { DEFAULT_CONFIG, OPTIONS } from './widget-data-chart.config';

describe('Data Chart options', () => {
  it.each([
    { series: 'value', shown: ['showDataPoints'] },
    { series: 'average', shown: [] },
    { series: 'both', shown: ['trackAgainstAverage', 'showDataPoints'] }
  ] as const)('show only what applies to the series displayed: $series', ({ series, shown }) => {
    const depending = flatOptions(OPTIONS).filter(option => option.shownWhen);
    expect(depending.filter(option => option.shownWhen?.({ ...DEFAULT_CONFIG, series })).map(option => option.key)).toEqual(shown);
  });
});
