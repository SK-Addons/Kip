import type { IElectricalTemplateSeriesDefinition, TElectricalExpansionMode, TElectricalFamilyKey } from './kip-series-contract';

export type ElectricalWidgetSelector = IElectricalTemplateSeriesDefinition['ownerWidgetSelector'];

export interface IElectricalWidgetFamilyDescriptor {
  selector: ElectricalWidgetSelector;
  familyKey: TElectricalFamilyKey;
  selfRootPath: `self.electrical.${TElectricalFamilyKey}`;
  displayTitle: string;
  templateExpansionMode: TElectricalExpansionMode | null;
  /** The metrics KIP keeps history for, as the end of their path; one that ends like another comes first. */
  historyMetricSuffixes: readonly string[];
}

export const ELECTRICAL_WIDGET_FAMILY_DESCRIPTORS: Readonly<Record<ElectricalWidgetSelector, IElectricalWidgetFamilyDescriptor>> = {
  'widget-bms': {
    selector: 'widget-bms',
    familyKey: 'batteries',
    selfRootPath: 'self.electrical.batteries',
    displayTitle: 'Battery Monitor',
    templateExpansionMode: 'bms-battery-tree',
    historyMetricSuffixes: ['.capacity.stateOfCharge', '.stateOfCharge', '.current']
  },
  'widget-solar-charger': {
    selector: 'widget-solar-charger',
    familyKey: 'solar',
    selfRootPath: 'self.electrical.solar',
    displayTitle: 'Solar Charger',
    templateExpansionMode: 'solar-tree',
    historyMetricSuffixes: ['.panelPower', '.current']
  },
  'widget-charger': {
    selector: 'widget-charger',
    familyKey: 'chargers',
    selfRootPath: 'self.electrical.chargers',
    displayTitle: 'Charger',
    templateExpansionMode: 'charger-tree',
    historyMetricSuffixes: ['.voltage', '.current']
  },
  'widget-inverter': {
    selector: 'widget-inverter',
    familyKey: 'inverters',
    selfRootPath: 'self.electrical.inverters',
    displayTitle: 'Inverter',
    templateExpansionMode: 'inverter-tree',
    historyMetricSuffixes: ['.voltage', '.current']
  },
  'widget-alternator': {
    selector: 'widget-alternator',
    familyKey: 'alternators',
    selfRootPath: 'self.electrical.alternators',
    displayTitle: 'Alternator',
    templateExpansionMode: 'alternator-tree',
    historyMetricSuffixes: ['.voltage', '.current']
  },
  'widget-ac': {
    selector: 'widget-ac',
    familyKey: 'ac',
    selfRootPath: 'self.electrical.ac',
    displayTitle: 'AC',
    templateExpansionMode: 'ac-tree',
    historyMetricSuffixes: [
      '.line1.voltage', '.line2.voltage', '.line3.voltage',
      '.line1.current', '.line2.current', '.line3.current',
      '.line1.frequency', '.line2.frequency', '.line3.frequency'
    ]
  }
};

export function isElectricalWidgetSelector(value: string | null | undefined): value is ElectricalWidgetSelector {
  if (!value) {
    return false;
  }

  return Object.hasOwn(ELECTRICAL_WIDGET_FAMILY_DESCRIPTORS, value);
}

export function getElectricalWidgetFamilyDescriptor(selector: string | null | undefined): IElectricalWidgetFamilyDescriptor | null {
  if (!isElectricalWidgetSelector(selector)) {
    return null;
  }

  return ELECTRICAL_WIDGET_FAMILY_DESCRIPTORS[selector];
}

/**
 * The metrics KIP keeps history for in an electrical family.
 *
 * @param mode The expansion mode of the family's template series.
 * @returns The end of each metric's path.
 * @example historyMetricSuffixes('solar-tree') // ['.panelPower', '.current']
 */
export function historyMetricSuffixes(mode: TElectricalExpansionMode): readonly string[] {
  return Object.values(ELECTRICAL_WIDGET_FAMILY_DESCRIPTORS)
    .find(descriptor => descriptor.templateExpansionMode === mode)?.historyMetricSuffixes ?? [];
}
