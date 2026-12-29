import type { IElectricalTemplateSeriesDefinition, TElectricalExpansionMode, TElectricalFamilyKey } from './kip-series-contract';

export type ElectricalWidgetSelector = IElectricalTemplateSeriesDefinition['ownerWidgetSelector'];

export interface IElectricalWidgetFamilyDescriptor {
  selector: ElectricalWidgetSelector;
  familyKey: TElectricalFamilyKey;
  displayTitle: string;
  templateExpansionMode: TElectricalExpansionMode | null;
}

export const ELECTRICAL_WIDGET_FAMILY_DESCRIPTORS: Readonly<Record<ElectricalWidgetSelector, IElectricalWidgetFamilyDescriptor>> = {
  'widget-bms': {
    selector: 'widget-bms',
    familyKey: 'batteries',
    displayTitle: 'Battery Monitor',
    templateExpansionMode: 'bms-battery-tree'
  },
  'widget-solar-charger': {
    selector: 'widget-solar-charger',
    familyKey: 'solar',
    displayTitle: 'Solar Charger',
    templateExpansionMode: 'solar-tree'
  },
  'widget-charger': {
    selector: 'widget-charger',
    familyKey: 'chargers',
    displayTitle: 'Charger',
    templateExpansionMode: 'charger-tree'
  },
  'widget-inverter': {
    selector: 'widget-inverter',
    familyKey: 'inverters',
    displayTitle: 'Inverter',
    templateExpansionMode: 'inverter-tree'
  },
  'widget-alternator': {
    selector: 'widget-alternator',
    familyKey: 'alternators',
    displayTitle: 'Alternator',
    templateExpansionMode: 'alternator-tree'
  },
  'widget-ac': {
    selector: 'widget-ac',
    familyKey: 'ac',
    displayTitle: 'AC',
    templateExpansionMode: 'ac-tree'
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
