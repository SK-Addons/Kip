import { describe, expect, it } from 'vitest';
import { ELECTRICAL_METRICS, historyPath, IKipConcreteSeriesDefinition, IKipSeriesDefinition, IKipTemplateSeriesDefinition, isKipConcreteSeriesDefinition, isKipSeriesEnabled, isKipTemplateSeriesDefinition, } from './kip-series-contract';

describe('kip-series-contract guards', () => {
    const concreteSeries: IKipConcreteSeriesDefinition = {
        seriesId: 'widget-1:datachart',
        datasetUuid: 'widget-1',
        ownerWidgetUuid: 'widget-1',
        ownerWidgetSelector: 'widget-data-chart',
        path: 'navigation.speedThroughWater',
        expansionMode: null,
        allowedIds: null,
        context: 'vessels.self',
        source: 'default',
        timeScale: 'minute',
        period: 10,
        retentionDurationMs: null,
        sampleTime: 1000,
        enabled: true,
    };

    const templateSeries: IKipTemplateSeriesDefinition = {
        seriesId: 'widget-2:bms-template',
        datasetUuid: 'widget-2:bms-template',
        ownerWidgetUuid: 'widget-2',
        ownerWidgetSelector: 'widget-bms',
        path: 'self.electrical.batteries.*',
        expansionMode: 'bms-battery-tree',
        familyKey: 'batteries',
        allowedIds: ['house', 'start'],
        context: 'vessels.self',
        source: 'default',
        timeScale: 'hour',
        period: 24,
        retentionDurationMs: 86400000,
        sampleTime: null,
        enabled: true,
    };

    const solarTemplateSeries: IKipTemplateSeriesDefinition = {
        seriesId: 'widget-3:solar-template',
        datasetUuid: 'widget-3:solar-template',
        ownerWidgetUuid: 'widget-3',
        ownerWidgetSelector: 'widget-solar-charger',
        path: 'self.electrical.solar.*',
        expansionMode: 'solar-tree',
        familyKey: 'solar',
        allowedIds: ['port', 'starboard'],
        context: 'vessels.self',
        source: 'default',
        timeScale: 'hour',
        period: 24,
        retentionDurationMs: 86400000,
        sampleTime: null,
        enabled: true,
    };

    it('identifies concrete series definitions', () => {
        const value: IKipSeriesDefinition = concreteSeries;

        expect(isKipConcreteSeriesDefinition(value)).toBe(true);
        expect(isKipTemplateSeriesDefinition(value)).toBe(false);
    });

    it('identifies template series definitions', () => {
        const value: IKipSeriesDefinition = templateSeries;

        expect(isKipTemplateSeriesDefinition(value)).toBe(true);
        expect(isKipConcreteSeriesDefinition(value)).toBe(false);
    });

    it('treats enabled false as disabled', () => {
        expect(isKipSeriesEnabled(concreteSeries)).toBe(true);
        expect(isKipSeriesEnabled({ ...concreteSeries, enabled: false })).toBe(false);
    });

    it('preserves template allowedIds filters for battery templates', () => {
        const value: IKipSeriesDefinition = templateSeries;

        if (!isKipTemplateSeriesDefinition(value)) {
            throw new Error('Expected template series definition');
            return;
        }

        expect(value.allowedIds).toEqual(['house', 'start']);
    });

    it('preserves template allowedIds filters for solar templates', () => {
        const value: IKipSeriesDefinition = solarTemplateSeries;

        if (!isKipTemplateSeriesDefinition(value)) {
            throw new Error('Expected template series definition');
            return;
        }

        expect(value.allowedIds).toEqual(['port', 'starboard']);
    });

    it('keeps concrete series free of template expansion state', () => {
        const value: IKipSeriesDefinition = concreteSeries;

        if (!isKipConcreteSeriesDefinition(value)) {
            throw new Error('Expected concrete series definition');
            return;
        }

        expect(value.expansionMode ?? null).toBeNull();
        expect(value.allowedIds ?? null).toBeNull();
    });
});

describe('historyPath', () => {
  it.each(['navigation.speedOverGround', 'self.navigation.speedOverGround', ' vessels.self.navigation.speedOverGround '])('gives the path without its prefix: %s', path => {
    expect(historyPath(path)).toBe('navigation.speedOverGround');
  });

  it('removes the prefix only where the path starts', () => {
    expect(historyPath('selfie.self.value')).toBe('selfie.self.value');
  });

  it.each([undefined, null, 12])('gives an empty path for what is not a text: %s', value => {
    expect(historyPath(value)).toBe('');
  });
});

describe('ELECTRICAL_METRICS', () => {
  it.each(Object.entries(ELECTRICAL_METRICS))('has no metric that ends like another, which would hide the device: %s', (_family, metrics) => {
    expect(metrics.filter(metric => metrics.some(other => metric.endsWith(`.${other}`)))).toEqual([]);
  });
});
