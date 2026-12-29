import { computed, type Signal, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';
import { FakeWidgetData } from '../../../test-helpers/fake-widget-data';
import type { IPathUpdateWithPath } from '../../core/data/data.service';
import { UnitsService } from '../../core/data/units.service';
import { States } from '../../core/interfaces/signalk-interfaces';
import { WidgetDataDirective } from '../../core/widget/widget-data.directive';
import { NO_READING, type Reading } from '../../core/widget/widget-reading';
import { WidgetRuntimeDirective } from '../../core/widget/widget-runtime.directive';
import { DEVICE_PATHS_KEY, deviceDiscoveryPath } from './device-discovery';
import { type Device, type DeviceMetrics, deviceReadings, powerOf } from './device-readings';

const PATHS = { [DEVICE_PATHS_KEY]: deviceDiscoveryPath('self.pumps.*', 'Pumps') };
const METRICS = {
  name: { path: 'name', type: 'text', descriptive: true },
  flow: { path: ['output.flow', 'flow'], unit: 'l' },
  heat: { path: 'heat', userUnit: 'Temperature' },
  on: { path: 'on', type: 'flag' }
} satisfies DeviceMetrics;

const { pathUpdate, staleUpdate } = FakeWidgetData;

describe('deviceReadings', () => {
  let live: Subject<IPathUpdateWithPath>;
  let streams: FakeWidgetData;
  let pumps: Signal<readonly Device<typeof METRICS>[]>;
  const selected = signal<string[] | null>([]);
  const ignoreZones = signal(false);
  const temperature = signal('c');

  beforeEach(() => {
    selected.set([]);
    ignoreZones.set(false);
    temperature.set('c');
    live = new Subject();
    streams = new FakeWidgetData({ [DEVICE_PATHS_KEY]: { live$: live } });
    TestBed.configureTestingModule({
      providers: [
        { provide: WidgetDataDirective, useValue: streams },
        { provide: WidgetRuntimeDirective, useValue: { options: computed(() => ({ ignoreZones: ignoreZones() })) } },
        {
          provide: UnitsService, useValue: {
            convertToUnit: (unit: string, value: number) => value * ({ l: 10, c: 1, f: 2 }[unit] ?? NaN),
            getSymbol: (unit: string | null) => unit ?? '',
            getDefaults: () => ({ Temperature: temperature() })
          }
        }
      ]
    });
    pumps = TestBed.runInInjectionContext(() => deviceReadings(PATHS, METRICS, selected));
    TestBed.tick();
  });

  const push = (...updates: IPathUpdateWithPath[]) => updates.forEach(update => live.next(update));

  it('finds the devices, sorted by id, with each metric in its unit', () => {
    push(pathUpdate('self.pumps.b.flow', 2), pathUpdate('self.pumps.a.name', 'Bilge'), pathUpdate('self.pumps.a.on', 'ON'));
    expect(pumps().map(pump => pump.id)).toEqual(['a', 'b']);
    expect(pumps()[0].name.value).toBe('Bilge');
    expect(pumps()[0].on.value).toBe(true);
    // Nothing received: no value, but its unit.
    expect(pumps()[0].flow).toMatchObject({ value: null, received: false, unit: 'l' });
    expect(pumps()[1].flow).toMatchObject({ value: 20, unit: 'l', state: States.Normal });
  });

  it('sorts numbered ids as numbers', () => {
    push(...['10', '2', '1'].map(id => pathUpdate(`self.pumps.${id}.flow`, 1)));
    expect(pumps().map(pump => pump.id)).toEqual(['1', '2', '10']);
  });

  it('ignores a path it does not show, another root, and a device without a metric', () => {
    push(pathUpdate('self.pumps.a.serial', 1), pathUpdate('self.pumps.a', {}), pathUpdate('self.tanks.a.flow', 1));
    expect(pumps()).toEqual([]);
  });

  it('gives no value to a metric of another type', () => {
    push(pathUpdate('self.pumps.a.name', 5), pathUpdate('self.pumps.a.flow', 'n/a'), pathUpdate('self.pumps.a.on', 7));
    const [pump] = pumps();
    expect([pump.name.value, pump.flow.value, pump.on.value]).toEqual([null, null, null]);
  });

  it('takes the first path that has a value now, then the first stale one', () => {
    push(pathUpdate('self.pumps.a.flow', 1));
    expect(pumps()[0].flow.value).toBe(10);
    push(pathUpdate('self.pumps.a.output.flow', 2));
    expect(pumps()[0].flow.value).toBe(20);
    push(staleUpdate('self.pumps.a.output.flow', 2));
    expect(pumps()[0].flow).toMatchObject({ value: 10, staleness: { stale: false } });
    push(staleUpdate('self.pumps.a.flow', 1));
    expect(pumps()[0].flow).toMatchObject({ value: 20, staleness: { stale: true } });
  });

  it('takes a path with metadata only as not received, and does not count its staleness', () => {
    push(pathUpdate('self.pumps.a.flow', 1), pathUpdate('self.pumps.a.heat', undefined));
    expect(pumps()[0].heat).toMatchObject({ value: null, received: false, unit: 'c' });
    expect(streams.used.get('self.pumps.a.heat')).toBe(false);
    push(pathUpdate('self.pumps.a.heat', null));
    expect(pumps()[0].heat.received).toBe(true);
    expect(streams.used.get('self.pumps.a.heat')).toBe(true);
  });

  it('skips a path whose value is of another type', () => {
    push(pathUpdate('self.pumps.a.output.flow', 'n/a'), pathUpdate('self.pumps.a.flow', 1));
    expect(pumps()[0].flow.value).toBe(10);
  });

  it('follows the selection, and counts the staleness of the devices shown only', () => {
    push(pathUpdate('self.pumps.a.flow', 1), pathUpdate('self.pumps.b.flow', 1), pathUpdate('self.pumps.b.name', 'Deck'));
    expect(streams.used.get('self.pumps.a.flow')).toBe(true);
    selected.set(['b']);
    TestBed.tick();
    push(pathUpdate('self.pumps.a.flow', 2), pathUpdate('self.pumps.b.flow', 2));
    expect(pumps().map(pump => pump.id)).toEqual(['b']);
    expect(streams.used.get('self.pumps.a.flow')).toBe(false);
    expect(streams.used.get('self.pumps.b.flow')).toBe(true);
    expect(streams.used.get('self.pumps.b.name')).toBe(false);
  });

  it('sorts the selected devices too', () => {
    selected.set(['10', '2']);
    TestBed.tick();
    push(pathUpdate('self.pumps.10.flow', 1), pathUpdate('self.pumps.2.flow', 1));
    expect(pumps().map(pump => pump.id)).toEqual(['2', '10']);
  });

  it('shows no device, and counts no staleness, without a selection; keeps what came meanwhile', () => {
    selected.set(null);
    TestBed.tick();
    push(pathUpdate('self.pumps.a.flow', 1));
    expect(pumps()).toEqual([]);
    expect(streams.used.get('self.pumps.a.flow')).toBe(false);
    selected.set([]);
    TestBed.tick();
    expect(pumps()[0].flow.value).toBe(10);
  });

  it('finds devices under another discovery path of the widget', () => {
    const paths = { ...PATHS, valves: deviceDiscoveryPath('self.valves.*', 'Valves') };
    const valves = TestBed.runInInjectionContext(() => deviceReadings(paths, METRICS, () => [], { key: 'valves' }));
    TestBed.tick();
    expect(streams.observed).toEqual([DEVICE_PATHS_KEY, 'valves']);
    expect(valves()).toEqual([]);
  });

  it('works out a unit from the units of the user', () => {
    const boilers = TestBed.runInInjectionContext(() => deviceReadings(PATHS, {
      heat: { path: 'heat', unit: user => user['Temperature'] === 'f' ? 'f' : 'c' }
    }, () => []));
    TestBed.tick();
    push(pathUpdate('self.pumps.a.heat', 20));
    temperature.set('k');
    expect(boilers()[0].heat).toMatchObject({ value: 20, unit: 'c' });
    temperature.set('f');
    expect(boilers()[0].heat).toMatchObject({ value: 40, unit: 'f' });
  });

  it('takes a device id of several path segments', () => {
    const parts = TestBed.runInInjectionContext(() => deviceReadings(PATHS, METRICS, () => [], { idParts: 2 }));
    TestBed.tick();
    push(pathUpdate('self.pumps.bilge.0.output.flow', 1), pathUpdate('self.pumps.bilge.flow', 1));
    expect(parts().map(pump => [pump.id, pump.flow.value])).toEqual([['bilge.0', 10]]);
  });

  it('keeps the same object for a device none of whose readings changed', () => {
    push(pathUpdate('self.pumps.a.flow', 1), pathUpdate('self.pumps.b.flow', 1));
    const [a, b] = pumps();
    push(pathUpdate('self.pumps.b.flow', 2), pathUpdate('self.pumps.a.flow', 1));
    expect(pumps()[0]).toBe(a);
    expect(pumps()[1]).not.toBe(b);
  });

  it('follows the unit the user chose, and ignoreZones', () => {
    push(pathUpdate('self.pumps.a.heat', 20, States.Alarm));
    expect(pumps()[0].heat).toMatchObject({ value: 20, unit: 'c', state: States.Alarm });
    temperature.set('f');
    ignoreZones.set(true);
    expect(pumps()[0].heat).toMatchObject({ value: 40, unit: 'f', state: null });
  });
});

describe('powerOf', () => {
  const reading = (value: number | null): Reading<number> => ({ ...NO_READING, value, received: true });

  it('gives the power a device sends, else the one worked out', () => {
    expect(powerOf({ voltage: reading(230), current: reading(2), power: reading(400) }).value).toBe(400);
    expect(powerOf({ voltage: reading(230), current: reading(2), power: NO_READING })).toMatchObject({ value: 460, unit: 'W', received: true });
    expect(powerOf({ voltage: reading(12), current: reading(5) })).toMatchObject({ value: 60, received: true });
  });

  it('is not received from a voltage alone: a line without a power is left out of a total', () => {
    expect(powerOf({ voltage: reading(230), current: NO_READING, power: NO_READING }).received).toBe(false);
    expect(powerOf({ voltage: reading(230), current: reading(null) })).toMatchObject({ value: null, received: true });
  });

  it('is stale with its voltage and current when no power is sent, even without a value', () => {
    const stale = (value: number | null): Reading<number> => ({ ...reading(value), staleness: { stale: true, since: null, lastValue: value } });

    expect(powerOf({ voltage: stale(12), current: stale(null), power: NO_READING })).toMatchObject({ value: null, received: true, staleness: { stale: true } });
  });
});
