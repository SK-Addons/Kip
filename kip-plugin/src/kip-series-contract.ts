export type THistoryMethod = 'min' | 'max' | 'avg' | 'sma' | 'ema';

export type TElectricalFamilyKey = 'batteries' | 'solar' | 'chargers' | 'inverters' | 'alternators' | 'ac';
export type TElectricalExpansionMode = 'bms-battery-tree' | 'solar-tree' | 'charger-tree' | 'inverter-tree' | 'alternator-tree' | 'ac-tree';

/**
 * The metrics recorded for each device of an electrical family: the end of their path, after the device's id. No metric
 * ends like another of its family.
 */
export const ELECTRICAL_METRICS: Readonly<Record<TElectricalFamilyKey, readonly string[]>> = {
  batteries: ['capacity.stateOfCharge', 'current'],
  solar: ['current', 'panelPower'],
  chargers: ['voltage', 'current'],
  inverters: ['voltage', 'current'],
  alternators: ['voltage', 'current'],
  ac: [
    'line1.voltage', 'line1.current', 'line1.frequency',
    'line2.voltage', 'line2.current', 'line2.frequency',
    'line3.voltage', 'line3.current', 'line3.frequency'
  ]
};

/**
 * The path that holds the devices of an electrical family.
 *
 * @param family The family.
 * @returns The path, without `self.`.
 * @example electricalRoot('batteries') // 'electrical.batteries'
 */
export function electricalRoot(family: TElectricalFamilyKey): `electrical.${TElectricalFamilyKey}` {
  return `electrical.${family}`;
}

/** The chart widgets, by selector, with the end of the series id of each of their datasets. Stored series have these ids: keep them. */
export const CHART_SERIES: Readonly<Record<string, readonly string[]>> = {
  'widget-data-chart': ['datachart'],
  'widget-windtrends-chart': ['wind-direction', 'wind-speed']
};

/**
 * A device selected in an electrical widget, by its id under the family root. Its data comes from
 * the series' own source. KIP 4.8 also sent a per-device `source`: it is accepted and ignored.
 */
export interface IElectricalTrackedDeviceRef {
  id: string;
  /** @deprecated Sent by KIP 4.8; ignored. */
  source?: string | null;
}

/**
 * Tracked devices by id: one `{ id }` per device, sorted. A per-device `source` (KIP 4.8) is dropped.
 *
 * @param values The tracked devices as received.
 * @returns The devices; empty when there is none.
 *
 * @example
 * normalizeTrackedDeviceRefs([{ id: 'mppt1', source: 'a' }, { id: 'mppt1', source: 'b' }]) // [{ id: 'mppt1' }]
 */
export function normalizeTrackedDeviceRefs(values: readonly IElectricalTrackedDeviceRef[] | null | undefined): IElectricalTrackedDeviceRef[] {
  if (!Array.isArray(values)) {
    return [];
  }

  const ids = new Set<string>();
  values.forEach(value => {
    const id = value && typeof value === 'object' && typeof value.id === 'string' ? value.id.trim() : '';
    if (id) {
      ids.add(id);
    }
  });

  return Array.from(ids).sort((left, right) => left.localeCompare(right)).map(id => ({ id }));
}

/**
 * A path of the user's vessel as the History API names it, without `self.` or `vessels.self.`.
 *
 * @param path A path, with or without its prefix, as received.
 * @returns The path without the prefix; empty when it is not a text.
 * @example historyPath('self.navigation.speedOverGround') // 'navigation.speedOverGround'
 */
export function historyPath(path: unknown): string {
  return typeof path === 'string' ? path.trim().replace(/^(vessels\.)?self\./, '') : '';
}

interface IKipSeriesDefinitionBase {
  seriesId: string;
  datasetUuid: string;
  ownerWidgetUuid: string;
  ownerWidgetSelector: string | null;
  path: string;
  source?: string | null;
  context?: string | null;
  timeScale?: string | null;
  period?: number | null;
  retentionDurationMs?: number | null;
  sampleTime?: number | null;
  enabled: boolean;
  methods?: readonly THistoryMethod[];
  reconcileTs?: number;
}

export interface IKipConcreteSeriesDefinition extends IKipSeriesDefinitionBase {
  expansionMode?: null;
  familyKey?: null;
  allowedIds?: null;
  trackedDevices?: null;
}

export interface IElectricalTemplateSeriesDefinition extends IKipSeriesDefinitionBase {
  ownerWidgetSelector:
  | 'widget-bms'
  | 'widget-solar-charger'
  | 'widget-charger'
  | 'widget-inverter'
  | 'widget-alternator'
  | 'widget-ac';
  expansionMode: TElectricalExpansionMode;
  familyKey?: TElectricalFamilyKey | null;
  allowedIds?: readonly string[] | null;
  trackedDevices?: readonly IElectricalTrackedDeviceRef[] | null;
}

export type IKipTemplateSeriesDefinition = IElectricalTemplateSeriesDefinition;

/** @deprecated Use IElectricalTemplateSeriesDefinition */
export type IBmsTemplateSeriesDefinition = IElectricalTemplateSeriesDefinition;
/** @deprecated Use IElectricalTemplateSeriesDefinition */
export type ISolarTemplateSeriesDefinition = IElectricalTemplateSeriesDefinition;

export type IKipSeriesDefinition = IKipConcreteSeriesDefinition | IKipTemplateSeriesDefinition;

export function isKipTemplateSeriesDefinition(series: IKipSeriesDefinition): series is IKipTemplateSeriesDefinition {
  return series.expansionMode === 'bms-battery-tree'
    || series.expansionMode === 'solar-tree'
    || series.expansionMode === 'charger-tree'
    || series.expansionMode === 'inverter-tree'
    || series.expansionMode === 'alternator-tree'
    || series.expansionMode === 'ac-tree';
}

export function isKipElectricalTemplateSeriesDefinition(series: IKipSeriesDefinition): series is IElectricalTemplateSeriesDefinition {
  return isKipTemplateSeriesDefinition(series);
}

export function isKipBmsTemplateSeriesDefinition(series: IKipSeriesDefinition): series is IBmsTemplateSeriesDefinition {
  return series.expansionMode === 'bms-battery-tree' && (series.familyKey == null || series.familyKey === 'batteries');
}

export function isKipSolarTemplateSeriesDefinition(series: IKipSeriesDefinition): series is ISolarTemplateSeriesDefinition {
  return series.expansionMode === 'solar-tree' && (series.familyKey == null || series.familyKey === 'solar');
}

export function isKipConcreteSeriesDefinition(series: IKipSeriesDefinition): series is IKipConcreteSeriesDefinition {
  return series.expansionMode == null;
}

export function isKipSeriesEnabled(series: Pick<IKipSeriesDefinitionBase, 'enabled'>): boolean {
  return series.enabled;
}
