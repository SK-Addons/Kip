import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { FakeWidgetData } from '../../../test-helpers/fake-widget-data';
import type { IPathUpdateWithPath } from '../../core/data/data.service';
import { UnitsService } from '../../core/data/units.service';
import { States, type TState } from '../../core/interfaces/signalk-interfaces';
import { formatNumber } from '../../widget-kit/text/number-format.util';
import { WidgetDataDirective } from '../../widget-kit/runtime/widget-data.directive';
import { WidgetRuntimeDirective } from '../../widget-kit/runtime/widget-runtime.directive';
import { elementText } from '../../../test-helpers/element-text';
import { WidgetBmsComponent } from './widget-bms.component';

const ROOT = 'self.electrical.batteries';
const update = (path: string, value: unknown, state?: TState) => FakeWidgetData.pathUpdate(`${ROOT}.${path}`, value, state);
const stale = (path: string, lastValue: unknown) => FakeWidgetData.staleUpdate(`${ROOT}.${path}`, lastValue);

/** The factor of each unit the widget uses. */
const FACTORS: Record<string, number> = { percent: 100, Ah: 1 / 3600 };
const SYMBOLS: Record<string, string> = { percent: '%', celsius: '°C' };
const units = {
  convertToUnit: (unit: string, value: number) => value * (FACTORS[unit] ?? 1),
  getDefaults: () => ({ Temperature: 'celsius' }),
  getSymbol: (unit: string | null) => SYMBOLS[unit ?? ''] ?? unit ?? ''
};

describe('WidgetBmsComponent', () => {
  let fixture: ComponentFixture<WidgetBmsComponent>;
  let live: Subject<IPathUpdateWithPath>;
  let streams: FakeWidgetData;

  const host = () => fixture.nativeElement as HTMLElement;
  /** The text of each element, without the spaces around it. */
  const texts = (selector: string) => [...host().querySelectorAll(selector)].map(elementText);
  const volts = (value: number) => `${formatNumber(value, 1)}V`;
  const amps = (value: number) => `${formatNumber(value, 1, { signed: true })}A`;

  const setup = (initial: IPathUpdateWithPath[], options: Record<string, unknown> = {}) => {
    live = new Subject();
    streams = new FakeWidgetData({ devices: { initial, live$: live } });
    TestBed.configureTestingModule({
      providers: [
        { provide: WidgetDataDirective, useValue: streams },
        { provide: WidgetRuntimeDirective, useValue: { options: () => options } },
        { provide: UnitsService, useValue: units }
      ]
    });
    fixture = TestBed.createComponent(WidgetBmsComponent);
    fixture.componentRef.setInput('id', 'w-bms-1');
    fixture.componentRef.setInput('type', 'widget-bms');
    fixture.componentRef.setInput('theme', {});
    fixture.detectChanges();
  };
  const push = (...updates: IPathUpdateWithPath[]) => {
    updates.forEach(item => live.next(item));
    fixture.detectChanges();
  };
  const bank = (batteryIds: string[], connectionMode = 'parallel') => ({ bms: { banks: [{ id: 'b', name: 'House Bank', batteryIds, connectionMode }] } });

  it('shows a row per battery, with its charge, status, readings and time', () => {
    setup([
      update('house.name', 'House'),
      update('house.capacity.stateOfCharge', 0.78),
      update('house.voltage', 13.2),
      update('house.current', 18.4),
      update('house.temperature', 21),
      update('house.capacity.timeRemaining', 5400),
      update('start.capacity.stateOfCharge', 0.95),
      update('start.current', -0.6),
      update('spare.current', 0.1)
    ]);
    expect(texts('widget-title')).toEqual(['Batteries']);
    expect(texts('.name')).toEqual(['House', 'Battery spare', 'Battery start']);
    expect(texts('.big')).toEqual(['78%', '--%', '95%']);
    expect(texts('.chip')).toEqual(['Charging', 'Idle', 'Discharging']);
    expect(texts('.va')[0]).toBe(`${volts(13.2)}${amps(18.4)}`);
    expect(texts('.details')).toEqual([`243W · ${formatNumber(21, 1)}°C`, '', '']);
    expect(texts('.meta .muted')).toEqual(['1 h 30 m to full', 'State of charge', 'State of charge']);
    expect(host().querySelector('.seg')?.querySelectorAll('.lit')).toHaveLength(8);
    expect(host().querySelector('.ring')).toBeNull();
  });

  it('names the widget after its only battery, and does not repeat it in the row', () => {
    setup([update('house.name', 'House'), update('house.voltage', 13)]);
    expect(texts('widget-title')).toEqual(['House']);
    expect(texts('.name')).toEqual([]);
  });

  it('shows the remaining charge in Ah, for a battery that tells its capacity, and a big power in kW', () => {
    setup([
      update('house.voltage', 13), update('house.current', -100),
      update('house.capacity.actual', 720000), update('house.capacity.remaining', 360000),
      update('start.capacity.actual', 180000), update('start.capacity.remaining', 27000),
      update('zero.capacity.remaining', 27000)
    ]);
    expect(texts('.details')).toEqual([`${formatNumber(-1.3, 2)}kW · 100Ah`, `${formatNumber(7.5, 1)}Ah`, '']);
  });

  it('gives each reading the colour of its zone', () => {
    setup([
      update('start.capacity.stateOfCharge', 0.2, States.Warn), update('start.voltage', 11),
      update('start.temperature', 60, States.Alarm)
    ], { color: 'blue' });
    const color = (selector: string) => host().querySelector<HTMLElement>(selector)?.style.color;
    expect(host().querySelector<HTMLElement>('.elec')?.style.getPropertyValue('--value-color')).toBe('var(--kip-blue-color)');
    expect(color('.big')).toBe('var(--kip-zone-warn-color)');
    expect(color('.va widget-value')).toBe('');
    expect(color('.details widget-value')).toBe('var(--kip-zone-alarm-color)');
    expect(host().querySelector<HTMLElement>('.seg')?.style.getPropertyValue('--seg-color')).toBe('var(--kip-zone-warn-color)');
  });

  it('shows the rings', () => {
    setup([update('bat1.capacity.stateOfCharge', 0.5), update('bat1.current', 5)], { bmsLayout: 'rings' });
    expect(host().querySelector('.ring-value')?.getAttribute('stroke-dasharray')).toBe(`${0.5 * 2 * Math.PI * 42} 1000`);
    expect(texts('.ring .big')).toEqual(['50%']);
    expect(host().querySelector('.ecard')?.getAttribute('aria-label')).toBe('Battery bat1 50 percent');
    expect(host().querySelector('.erow')).toBeNull();
  });

  it('says so when there is no battery', () => {
    setup([update('bat1.lifetimeDischarge', 5)], bank(['bat1']));
    expect(host().querySelector('.elec-empty')).not.toBeNull();
  });

  describe('selection', () => {
    it('shows the selected batteries and the banks, and counts the staleness of what it shows', () => {
      setup([
        update('bat1.voltage', 12.4), update('bat2.voltage', 12.6), update('bat3.voltage', 12.7),
        update('bat2.name', 'Second'), update('bat2.lifetimeDischarge', 1000)
      ], { bms: { trackedDevices: [{ id: 'bat2' }], banks: bank(['bat1']).bms.banks } });
      expect(texts('.name')).toEqual(['House BankBank', 'Second']);
      const used = (path: string) => streams.used.get(`${ROOT}.${path}`);
      expect([used('bat1.voltage'), used('bat2.voltage'), used('bat3.voltage')]).toEqual([true, true, false]);
      expect([used('bat2.name'), used('bat2.lifetimeDischarge')]).toEqual([false, false]);
    });

    it('lists the banks first, then the batteries that are in none', () => {
      setup([update('bat1.voltage', 12), update('bat2.voltage', 12), update('bat10.voltage', 12)], bank(['bat1']));
      expect(texts('.name')).toEqual(['House BankBank', 'Battery bat2', 'Battery bat10']);
      expect(texts('widget-title')).toEqual(['House Bank']);
    });
  });

  describe('bank', () => {
    const two = [
      update('a.voltage', 13), update('a.current', 10), update('a.capacity.timeRemaining', 3600),
      update('b.voltage', 13), update('b.current', 5), update('b.capacity.timeRemaining', 7200)
    ];

    it('adds up batteries in parallel', () => {
      setup(two, bank(['a', 'b']));
      expect(texts('.va')).toEqual([amps(15)]);
      expect(texts('.details')).toEqual(['195W']);
      expect(texts('.meta .muted')).toEqual(['1 h 30 m to full']);
    });

    it('takes the average current and the shortest time in series', () => {
      setup(two, bank(['a', 'b'], 'series'));
      expect(texts('.va')).toEqual([amps(7.5)]);
      expect(texts('.meta .muted')).toEqual(['1 h 00 m to full']);
    });

    it('shows no total while a battery has no value, and leaves out one that never sent it', () => {
      setup([...two, update('c.voltage', 13)], bank(['a', 'b', 'c']));
      expect(texts('.details')).toEqual(['195W']);
      push(update('b.current', null));
      expect(texts('.va')).toEqual([]);
      expect(texts('.details')).toEqual(['']);
    });

    it('works out the charge from the capacities, else from the average charge', () => {
      setup([update('a.capacity.stateOfCharge', 0.4), update('b.capacity.stateOfCharge', 0.6, States.Warn)], bank(['a', 'b']));
      expect(texts('.big')).toEqual(['50%']);
      expect(host().querySelector<HTMLElement>('.big')?.style.color).toBe('var(--kip-zone-warn-color)');
      push(update('a.capacity.remaining', 90000), update('a.capacity.actual', 360000));
      expect(texts('.big')).toEqual(['25%']);
    });

    it('shows a voltage only for a battery in a zone, and the temperature of the worst one', () => {
      setup([
        update('a.voltage', 13), update('b.voltage', 15, States.Alarm),
        update('a.temperature', 20), update('b.temperature', 50, States.Warn)
      ], bank(['a', 'b'], 'series'));
      expect(texts('.va')).toEqual([volts(15)]);
      expect(texts('.details')).toEqual([`${formatNumber(50, 1)}°C`]);
      push(update('b.voltage', 13));
      expect(texts('.va')).toEqual([]);
    });
  });

  describe('stale data', () => {
    const masked = () => [...host().querySelectorAll('.kip-stale-mask')]
      .map(element => ['erow', 'ecard', 'ring-dial', 'seg', 'big'].find(name => element.classList.contains(name)) ?? 'value');
    const battery = [update('a.capacity.stateOfCharge', 0.5), update('a.voltage', 13), update('a.current', 10), update('a.capacity.timeRemaining', 3600)];

    it.each([['rows', 'erow', ['big', 'seg']], ['rings', 'ecard', ['ring-dial']]] as const)('%s: masks the charge alone, then the battery', (bmsLayout, container, charge) => {
      setup(battery, { bmsLayout });
      push(stale('a.capacity.stateOfCharge', 0.5));
      expect(masked()).toEqual(charge);
      expect(texts('.big')).toEqual(['50%']);
      push(stale('a.voltage', 13), stale('a.current', 10), stale('a.capacity.timeRemaining', 3600));
      expect(masked()).toEqual([container]);
    });

    it('does not mask the place of a time there is not', () => {
      setup(battery);
      push(stale('a.capacity.timeRemaining', 0));
      expect(texts('.meta .muted')).toEqual(['State of charge']);
      expect(masked()).toEqual([]);
    });

    it('keeps the alarm of a stale battery in its bank, masked', () => {
      setup([
        update('a.temperature', 20), update('a.capacity.stateOfCharge', 0.5),
        update('b.temperature', 60, States.Alarm)
      ], bank(['a', 'b']));
      const item = stale('b.temperature', 60);
      push({ ...item, update: { ...item.update, state: States.Alarm } });
      expect(texts('.kip-stale-mask')).toEqual([`${formatNumber(60, 1)}°C`]);
    });

    it('masks the totals of a bank that a stale battery is part of', () => {
      setup([update('a.capacity.stateOfCharge', 0.5), update('a.voltage', 13), update('a.current', 10), update('b.voltage', 13), update('b.current', 5)], bank(['a', 'b']));
      push(stale('b.current', 5));
      expect(texts('.kip-stale-mask')).toEqual(['Charging', amps(15), '195W']);
    });
  });
});
