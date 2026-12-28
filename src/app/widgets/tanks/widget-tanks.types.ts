import type { TState } from '../../core/interfaces/signalk-interfaces';
import type { IPathStaleness } from '../../core/data/data.service';
import type { StaleByKey } from '../../widget-kit/stale/stale-reading';

/** Raw values for one tank (Signal K `tanks.<type>.<id>`), in SI units. */
export interface TankSnapshot {
  /** "<type>.<id>", e.g. "fuel.0" */
  id: string;
  type: string;
  instance: string;
  name?: string | null;
  /** ratio 0-1 */
  currentLevel?: number | null;
  currentLevelState?: TState | null;
  /** m3 */
  capacity?: number | null;
  /** m3 */
  currentVolume?: number | null;
  /** Readings Signal K declared stale, by path key; their values above are the last good ones. */
  stale?: StaleByKey;
}

/** One tank as displayed. */
export interface TankView {
  id: string;
  name: string;
  percentText: string;
  /** Accessible label: name and percentage. */
  ariaLabel: string;
  /** 0-1 for the bar; null with no reading (empty bar, no percent sign) */
  fraction: number | null;
  /** "124 / 690 L"; empty when neither volume nor capacity is known */
  volumeText: string;
  /** Bar colour: the tank type's palette colour, or the zone colour in a zone. */
  shapeColor: string;
  /** Percentage colour: contrast, or the zone colour in a zone. */
  valueColor: string;
  /** Set while the level is stale (last good value shown under a mask). */
  levelStaleness: IPathStaleness | null;
  /** Set while the volume is stale. */
  volumeStaleness: IPathStaleness | null;
}
