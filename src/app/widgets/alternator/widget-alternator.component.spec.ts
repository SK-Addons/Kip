import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';
import { FakeWidgetData } from '../../../test-helpers/fake-widget-data';
import type { IPathUpdateWithPath } from '../../core/data/data.service';
import { UnitsService } from '../../core/data/units.service';
import { States } from '../../core/interfaces/signalk-interfaces';
import { formatNumber as n } from '../../widget-kit/text/number-format.util';
import { WidgetDataDirective } from '../../widget-kit/runtime/widget-data.directive';
import { WidgetRuntimeDirective } from '../../widget-kit/runtime/widget-runtime.directive';
import { elementText } from '../../../test-helpers/element-text';
import { WidgetAlternatorComponent } from './widget-alternator.component';
import { PATHS } from './widget-alternator.config';

describe('WidgetAlternatorComponent', () => {
  let fixture: ComponentFixture<WidgetAlternatorComponent>;
  let live: Subject<IPathUpdateWithPath>;
  let streams: FakeWidgetData;

  const DEFAULTS = {
    color: 'blue', ignoreZones: false, alternatorLayout: 'simple', alternatorRatedCurrentA: null as number | null,
    alternator: { trackedDevices: [] as object[] } as object
  };
  const options = signal(DEFAULTS);
  const meta: Record<string, unknown> = {};
  const units = {
    convertToUnit: (unit: string, v: number) => unit === 'celsius' ? v - 273.15 : unit === 'rpm' ? v * 60 : v,
    getDefaults: () => ({ Temperature: 'celsius' }),
    getSymbol: (unit: string) => ({ celsius: '°C', percentraw: '%' } as Record<string, string>)[unit] ?? unit ?? ''
  };
  const { pathUpdate: update, staleUpdate } = FakeWidgetData;
  const MAIN = 'self.electrical.alternators.main';
  const boat = [
    update(`${MAIN}.name`, 'Main alternator'),
    update(`${MAIN}.chargingMode`, 'bulk'),
    update(`${MAIN}.voltage`, 14.2),
    update(`${MAIN}.current`, 60),
    update(`${MAIN}.power`, 852),
    update(`${MAIN}.temperature`, 345.15),
    update(`${MAIN}.fieldDrive`, 78),
    update(`${MAIN}.revolutions`, 100)
  ];
  const boatWith = (key: string, value: unknown) => [...boat.filter(({ path }) => path !== `${MAIN}.${key}`), update(`${MAIN}.${key}`, value)];

  const create = async (initial: IPathUpdateWithPath[], changed: Partial<typeof DEFAULTS> = {}) => {
    TestBed.resetTestingModule();
    options.set({ ...DEFAULTS, ...changed });
    live = new Subject<IPathUpdateWithPath>();
    streams = new FakeWidgetData({ devices: { initial, live$: live.asObservable() } }, path => meta[path] ?? null);
    await TestBed.configureTestingModule({
      imports: [WidgetAlternatorComponent],
      providers: [
        { provide: WidgetDataDirective, useValue: streams },
        { provide: WidgetRuntimeDirective, useValue: { options } },
        { provide: UnitsService, useValue: units }
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(WidgetAlternatorComponent);
    fixture.componentRef.setInput('id', 'w-alternator');
    fixture.componentRef.setInput('type', 'widget-alternator');
    fixture.componentRef.setInput('theme', {});
    fixture.detectChanges();
  };
  const push = (...updates: IPathUpdateWithPath[]) => {
    updates.forEach(item => live.next(item));
    fixture.detectChanges();
  };
  const host = () => fixture.nativeElement as HTMLElement;
  const masked = () => [...host().querySelectorAll('.kip-stale-mask')]
    .map(part => part.className.split(' ').find(name => !name.startsWith('kip-')) ?? elementText(part));
  /** The alternators as shown, in rows or dials. */
  const shown = () => [...host().querySelectorAll('[role=listitem]')].map(item => ({
    name: elementText(item.querySelector('.name')),
    state: elementText(item.querySelector('.chip')),
    stateColor: item.querySelector<HTMLElement>('.chip')?.style.getPropertyValue('--chip-color'),
    current: elementText(item.querySelector('.big')),
    limit: elementText(item.querySelector('.limit')),
    temperature: elementText(item.querySelector('.temperature')),
    pct: Number.parseFloat(item.querySelector<HTMLElement>('level-bar i')?.style.width ?? ''),
    readings: Object.fromEntries([...item.querySelectorAll('.label')].map(label => [elementText(label), elementText(label.nextElementSibling)])),
    off: item.classList.contains('off')
  }));
  const first = () => shown()[0];

  beforeEach(() => {
    for (const key of Object.keys(meta)) delete meta[key];
  });

  it('shows the current and temperature, then the voltage, power, field and speed', async () => {
    await create(boat);
    expect(PATHS).toMatchObject({ devices: { path: 'self.electrical.alternators.*' } });
    expect(shown()).toEqual([{
      name: 'Main alternator', state: 'Bulk', stateColor: 'var(--value-color)', current: `${n(60, 1)}A`, limit: '', temperature: '72°C', pct: expect.any(Number),
      readings: { 'DC out': `${n(14.2, 1)}V`, Power: '852W', Field: '78%', Speed: `${n(6000, 0)}rpm` }, off: false
    }]);
  });

  it('shows the same on a dial', async () => {
    await create(boat, { alternatorLayout: 'dial', alternatorRatedCurrentA: 120 });
    expect(first()).toMatchObject({ current: `${n(60, 1)}A`, temperature: '72°C', state: 'Bulk' });
    expect(first().readings).toHaveProperty('Speed');
    expect(host().querySelector('.arc-value')?.getAttribute('stroke-dasharray')).toBe('50 100');
  });

  it('shows only what the alternator sends, with its power worked out', async () => {
    await create([update(`${MAIN}.voltage`, 14), update(`${MAIN}.current`, 38.5)]);
    expect(first()).toMatchObject({ name: 'Alternator main', state: '', temperature: '', readings: { 'DC out': `${n(14, 1)}V`, Power: '539W' } });
    expect(Object.keys(first().readings)).toEqual(['DC out', 'Power']);
    push(update(`${MAIN}.current`, null));
    expect(first()).toMatchObject({ current: '--A', readings: { Power: '--W' } });
  });

  it('names the voltage from the bus the alternator sends', async () => {
    await create([...boat, update(`${MAIN}.associatedBus`, 'House')]);
    expect(Object.keys(first().readings)).toEqual(['House', 'Power', 'Field', 'Speed']);
  });

  it('takes realPower for the power', async () => {
    await create([update(`${MAIN}.voltage`, 14), update(`${MAIN}.realPower`, 1500)]);
    expect(first().readings['Power']).toBe(`${n(1.5, 2)}kW`);
  });

  it('shows the current against the range of Signal K, else the rating of the options, else the highest seen', async () => {
    await create(boat);
    expect(first()).toMatchObject({ limit: '' });
    expect(first().pct).toBeCloseTo(60 / 70 * 100);
    options.set({ ...DEFAULTS, alternatorRatedCurrentA: 120 });
    fixture.detectChanges();
    expect(first()).toMatchObject({ limit: '/ 120', pct: 50 });
    meta[`${MAIN}.current`] = { displayScale: { lower: 0, upper: 80 }, zones: [{ lower: 70, state: 'warn' }] };
    streams.metaChanged(`${MAIN}.current`);
    fixture.detectChanges();
    expect(first()).toMatchObject({ limit: '/ 80', pct: 75 });
    expect(host().querySelectorAll('level-bar b')).toHaveLength(1);
  });

  it('colours only the reading in a zone', async () => {
    await create([...boat, update(`${MAIN}.temperature`, 381.15, States.Warn)]);
    expect([...host().querySelectorAll<HTMLElement>('widget-value')].filter(value => value.style.color).map(elementText)).toEqual(['108°C']);
  });

  it.each([['fault', 'var(--kip-zone-alarm-color)'], ['standby', 'var(--kip-contrast-dim-color)'], ['float', 'var(--value-color)']])(
    'colours the stage %s', async (stage, color) => {
      await create(boatWith('chargingMode', stage));
      expect(first()).toMatchObject({ stateColor: color, off: false });
    });

  describe('off', () => {
    /** The boat, its engine stopped. */
    const stopped = [...boatWith('revolutions', 0), update(`${MAIN}.current`, 0)];

    it('from its regulator, or a speed of zero', async () => {
      await create(boatWith('chargingMode', 'off'));
      expect(first()).toMatchObject({ off: true, state: 'Off', stateColor: 'var(--kip-contrast-dim-color)' });
      await create(stopped);
      expect(first()).toMatchObject({ off: true, state: 'Off', stateColor: 'var(--kip-contrast-dim-color)' });
    });

    it('not from a speed of zero while it gives a current', async () => {
      await create(boatWith('revolutions', 0));
      expect(first()).toMatchObject({ off: false, state: 'Bulk' });
    });

    it('still shows a fault', async () => {
      await create([...stopped, update(`${MAIN}.chargingMode`, 'fault')]);
      expect(first()).toMatchObject({ off: true, state: 'Fault', stateColor: 'var(--kip-zone-alarm-color)' });
    });

    it('not from a current of zero', async () => {
      await create([update(`${MAIN}.voltage`, 12.7), update(`${MAIN}.current`, 0)]);
      expect(first()).toMatchObject({ off: false, state: '', current: `${n(0, 1)}A` });
    });

    it('not from a stale regulator while a current comes in', async () => {
      await create(boatWith('chargingMode', 'off'));
      push(staleUpdate(`${MAIN}.chargingMode`, 'off'));
      expect(first()).toMatchObject({ off: false, state: 'Off' });
    });
  });

  it('shows the selected alternators only, and counts the staleness only of what it shows', async () => {
    await create([...boat, update('self.electrical.alternators.b.voltage', 14), update('self.electrical.alternators.b.regulatorTemperature', 300)],
      { alternator: { trackedDevices: [{ id: 'b' }] } });
    expect(shown().map(({ name }) => name)).toEqual(['Alternator b']);
    expect([...streams.used].filter(([, used]) => used).map(([path]) => path)).toEqual(['self.electrical.alternators.b.voltage']);
  });

  it('opens a KIP 4.8 configuration, with its card mode and one selection per source', async () => {
    const trackedDevices = [{ id: 'main', source: 'a', key: 'main||a' }, { id: 'main', source: 'b', key: 'main||b' }];
    await create(boat, { alternator: { trackedDevices, cardMode: { displayMode: 'compact', metrics: ['voltage'] } } });
    expect(shown().map(({ name, current }) => [name, current])).toEqual([['Main alternator', `${n(60, 1)}A`]]);
  });

  it('says so without an alternator', async () => {
    await create([update(`${MAIN}.name`, 'Main alternator')]);
    expect(elementText(host().querySelector('.elec-empty-title'))).toBe('No alternators detected');
  });

  describe('stale data', () => {
    it('masks what is stale, and the power worked out from it', async () => {
      await create(boat.filter(({ path }) => !path.endsWith('.power')));
      push(staleUpdate(`${MAIN}.temperature`, 345.15), staleUpdate(`${MAIN}.voltage`, 14.2));
      expect(first().temperature).toBe('72°C');
      expect(masked()).toEqual(['temperature', `${n(14.2, 1)}V`, '852W']);
    });

    it.each(['simple', 'dial'])('shows one mask on an alternator whose readings are all stale (%s)', async alternatorLayout => {
      await create([...boat, update('self.electrical.alternators.b.voltage', 14)], { alternatorLayout });
      push(...boat.filter(({ path }) => !path.endsWith('.name')).map(({ path, update: { data } }) => staleUpdate(path, data.value)));
      expect(masked()).toEqual([alternatorLayout === 'dial' ? 'ecard' : 'erow']);
    });
  });
});
