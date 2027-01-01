import { computed, inject, signal, type Signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { of, switchMap } from 'rxjs';
import { DataService, type IPathUpdate } from '../../../core/data/data.service';
import { UnitsService } from '../../../core/data/units.service';
import { convertedOr } from '../../../core/data/inverse-units';
import { readingOf, type Reading } from '../../../widget-kit/runtime/widget-reading';
import type { IFact } from './fact-table/fact-table.component';
import { formatMeasure } from './notification-format';

/** The most fields or data a card shows. */
export const MAX_FACTS = 8;

const NEVER_IGNORED = signal(false).asReadonly();

/**
 * Reads the value of a path for a card, in the unit the user chose for it. Call it where `inject()` works.
 *
 * @param path Full Signal K path; null for none.
 * @returns The value now, with its unit and zones; null when the path has none, or when Signal K timed it out.
 * @example private readonly value = injectReading(this.path);
 */
export function injectReading(path: Signal<string | null>): Signal<Reading<unknown> | null> {
  const data = inject(DataService);
  const units = inject(UnitsService);
  const latest = toSignal(toObservable(path).pipe(switchMap(name => name === null ? of(null) : data.readPath(name))), { initialValue: null });

  const isNumber = computed(() => typeof latest()?.data.value === 'number');
  const skUnit = computed(() => latest()?.meta?.units);
  const unit = computed(() => {
    skUnit();
    const name = path();
    return isNumber() && name !== null ? unitOf(name, units) : null;
  });
  const reading = readingOf({
    latest, unit, ignoreZones: NEVER_IGNORED, toValue: value => typeof value === 'number' && unit() ? units.convertToUnit(unit()!, value) : value
  }, units);
  return computed(() => isPresent(latest()) ? reading() : null);
}

/**
 * Reads the fields of the object of a path, for a table. Call it where `inject()` works.
 *
 * @param path Full Signal K path; null for none.
 * @returns The fields; empty when the path has no object.
 * @example private readonly fields = injectFields(this.path);
 */
export function injectFields(path: Signal<string | null>): Signal<IFact[]> {
  const data = inject(DataService);
  const units = inject(UnitsService);
  const object = toSignal(toObservable(path).pipe(switchMap(name => name === null ? of({}) : data.readObject(name))), { initialValue: {} });
  return computed(() => Object.entries<IPathUpdate>(object()).filter(([, update]) => isPresent(update)).slice(0, MAX_FACTS)
    .map(([name, update]) => ({ name: capitalized(name), value: fieldText(update.data.value, `${path()}.${name}`, units) })));
}

/** The unit the user chose for a path. A coordinate, which Signal K sends in degrees, is written as a position. */
function unitOf(path: string, units: UnitsService): string {
  if (path.endsWith('.latitude')) return 'latitudeMin';
  if (path.endsWith('.longitude')) return 'longitudeMin';
  return units.getConversionsForPath(path).base;
}

/** The path has a value now: one Signal K timed out does not count. */
function isPresent(update: IPathUpdate | null): boolean {
  return update !== null && !update.staleness.stale && update.data.value !== null && update.data.value !== undefined;
}

function fieldText(value: unknown, path: string, units: UnitsService): string {
  if (typeof value !== 'number') return valueText(value);
  const unit = unitOf(path, units);
  const symbol = units.getSymbol(unit);
  const converted = convertedOr(units.convertToUnit(unit, value), unit, value);
  if (converted === null) return '--';
  const text = valueText(converted);
  return symbol ? `${text}${symbol === '°' ? '' : ' '}${symbol}` : text;
}

/** A value as a card writes it: On or Off for a boolean, a text as it is. */
export function valueText(value: unknown): string {
  if (typeof value === 'boolean') return value ? 'On' : 'Off';
  return typeof value === 'number' ? formatMeasure(value) : String(value ?? '');
}

/** A name with its first letter in upper case, otherwise as it comes. */
export function capitalized(name: string): string {
  return name.charAt(0).toUpperCase() + name.slice(1);
}
