import { Component, computed, input } from '@angular/core';
import type { IUnitDefaults } from '../../core/data/units.service';
import type { ITheme } from '../../core/theme/theme.service';
import { paletteColorVar, zoneColorVar } from '../../core/theme/theme-colors.util';
import { formatNumber } from '../../core/utils/number-format.util';
import { trackedDeviceIds } from '../../core/utils/tracked-devices.util';
import { widgetConfig } from '../../core/widget/widget-config';
import { combine, firstLive, NO_READING, type Reading, readingText } from '../../core/widget/widget-reading';
import { type Device, type DeviceMetrics, deviceReadings } from '../../widget-kit/devices/device-readings';
import { clamp01, positiveOrNull } from '../../widget-kit/devices/electrical-format';
import { WidgetLayoutComponent } from '../../widget-kit/layout/widget-layout/widget-layout.component';
import { WidgetValueComponent } from '../../widget-kit/layout/widget-value/widget-value.component';
import { LevelBarComponent } from '../../widget-kit/gauges/level-bar/level-bar.component';
import { StaleGroupDirective } from '../../widget-kit/stale/stale-group.directive';
import { StaleReadingDirective } from '../../widget-kit/stale/stale-reading.directive';
import { DEFAULT_CONFIG, PATHS } from './widget-tanks.config';

const volumeUnit = (user: IUnitDefaults) => user['Volume'] === 'gallon' ? 'gallon' : 'liter';

/** What the widget shows of each tank (`tanks.<type>.<instance>`). */
const METRICS = {
  name: { path: 'name', type: 'text', descriptive: true },
  level: { path: 'currentLevel', unit: 'percent' },
  volume: { path: 'currentVolume', unit: volumeUnit },
  capacity: { path: 'capacity', unit: volumeUnit, descriptive: true }
} satisfies DeviceMetrics;

type Tank = Device<typeof METRICS>;

/** Names and colours of the tank types, in the order of display. Another type comes last, under its own name. */
const TYPES: ReadonlyMap<string, { label: string; color: string }> = new Map([
  ['fuel', { label: 'Fuel', color: 'yellow' }],
  ['freshWater', { label: 'Water', color: 'blue' }],
  ['wasteWater', { label: 'Grey', color: 'grey' }],
  ['blackWater', { label: 'Black', color: 'purple' }],
  ['lubrication', { label: 'Oil', color: 'orange' }],
  ['gas', { label: 'Gas', color: 'pink' }],
  ['liveWell', { label: 'Live well', color: 'green' }],
  ['baitWell', { label: 'Bait well', color: 'green' }],
  ['ballast', { label: 'Ballast', color: 'grey' }]
]);
const TYPE_ORDER = [...TYPES.keys()];

/** A tank as the columns and rows show it. */
interface TankView {
  id: string;
  name: string;
  ariaLabel: string;
  /** Percentage, 0-100: the one sent, else the volume against the capacity. */
  level: Reading<number>;
  /** Of the bar: its type's, or the zone's. */
  color: string;
  /** The one sent, else worked out from the level. */
  volume: Reading<number>;
  /** `124 / 690 L`; empty without a volume. */
  volumeText: string;
}

/**
 * Tank levels as columns or rows: percentage, name and volume, coloured by tank type. A level in a
 * zone takes the zone colour.
 */
@Component({
  selector: 'widget-tanks',
  templateUrl: './widget-tanks.component.html',
  styleUrl: './widget-tanks.component.scss',
  imports: [LevelBarComponent, StaleGroupDirective, StaleReadingDirective, WidgetLayoutComponent, WidgetValueComponent]
})
export class WidgetTanksComponent {
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  private readonly config = widgetConfig(DEFAULT_CONFIG);
  private readonly tanks = deviceReadings(PATHS, METRICS, () => trackedDeviceIds(this.config().tank.trackedDevices), { idParts: 2 });

  protected readonly layout = computed(() => this.config().tankLayout === 'rows' ? 'rows' : 'columns');
  protected readonly views = computed(() => {
    const tanks = this.tanks().filter(hasLevel).sort((a, b) => typeOrder(a) - typeOrder(b));
    return tanks.map(tank => tankView(tank, tanks.filter(other => typeOf(other) === typeOf(tank)).length > 1));
  });
}

const typeOf = (tank: Tank): string => tank.id.split('.')[0];

function typeOrder(tank: Tank): number {
  const order = TYPE_ORDER.indexOf(typeOf(tank));
  return order < 0 ? TYPE_ORDER.length : order;
}

/** A tank shows once it has sent a level, or a volume and a capacity, even with no reading now. */
function hasLevel({ level, volume, capacity }: Tank): boolean {
  return level.received || (volume.received && positiveOrNull(capacity.value) !== null);
}

/** @param numbered Several tanks have this type: its label alone does not tell them apart. */
function tankView(tank: Tank, numbered: boolean): TankView {
  const [type, instance] = tank.id.split('.');
  const label = TYPES.get(type)?.label ?? type;
  // Names live in Signal K: the one set on the level, then the one the sender gives.
  const name = tank.level.displayName || tank.name.value || (numbered ? `${label} ${instance}` : label);

  // The capacity does not change: only what is measured makes what is worked out stale.
  const capacity = positiveOrNull(tank.capacity.value);
  const sent = tank.level.value === null ? tank.level : { ...tank.level, value: clamp01(tank.level.value / 100) * 100 };
  const level = firstLive(sent, capacity
    ? combine([tank.volume], volume => clamp01(volume / capacity) * 100, tank.level.unit) : NO_READING);
  const volume = firstLive(tank.volume, capacity
    ? combine([sent], percent => capacity * percent / 100, tank.volume.unit) : NO_READING);

  const ofCapacity = tank.capacity.value === null ? '' : ` / ${formatNumber(tank.capacity.value, 0)}`;
  return {
    id: tank.id,
    name,
    ariaLabel: level.value === null ? `${name} no reading` : `${name} ${readingText(level.value, 0)} percent`,
    level,
    color: zoneColorVar(level.state) ?? paletteColorVar(TYPES.get(type)?.color),
    volume,
    volumeText: volume.value === null ? '' : `${formatNumber(volume.value, 0)}${ofCapacity} ${volume.unit}`
  };
}
