import { describe, expect, it } from 'vitest';
import { ELECTRICAL_METRICS, electricalRoot, type TElectricalFamilyKey } from '../../../core/contracts/kip-series-contract';
import { describeElectricalDualAxisSeries } from './electrical-history-chart.contract';

describe('describeElectricalDualAxisSeries', () => {
  it.each(Object.keys(ELECTRICAL_METRICS) as TElectricalFamilyKey[])('has an axis for every metric recorded: %s', family => {
    const withoutAxis = ELECTRICAL_METRICS[family].filter(metric => !describeElectricalDualAxisSeries(`${electricalRoot(family)}.main.${metric}`));

    expect(withoutAxis).toEqual([]);
  });
});
