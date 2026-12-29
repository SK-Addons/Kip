import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';
import { FakeWidgetData } from '../../../test-helpers/fake-widget-data';
import type { IPathUpdateWithPath } from '../../core/data/data.service';
import { UnitsService } from '../../core/data/units.service';
import { States, type TState } from '../../core/interfaces/signalk-interfaces';
import { formatNumber } from '../../widget-kit/text/number-format.util';
import { WidgetDataDirective } from '../../widget-kit/runtime/widget-data.directive';
import { WidgetRuntimeDirective } from '../../widget-kit/runtime/widget-runtime.directive';
import { WidgetSolarChargerComponent } from './widget-solar-charger.component';

const ROOT = 'self.electrical.solar';
const update = (path: string, value: unknown, state?: TState) => FakeWidgetData.pathUpdate(`${ROOT}.${path}`, value, state);
const stale = (path: string, lastValue: unknown) => FakeWidgetData.staleUpdate(`${ROOT}.${path}`, lastValue);
const units = {
  convertToUnit: (_unit: string, value: number) => value,
  getDefaults: () => ({ Temperature: 'celsius' }),
  getSymbol: (unit: string | null) => (unit === 'celsius' ? '°C' : unit ?? '')
};

describe('WidgetSolarChargerComponent', () => {
  let fixture: ComponentFixture<WidgetSolarChargerComponent>;
  let live: Subject<IPathUpdateWithPath>;
  let streams: FakeWidgetData;
  const options = signal<Record<string, unknown>>({});

  const host = () => fixture.nativeElement as HTMLElement;
  /** The text of each element, without the spaces around it. */
  const texts = (selector: string) => [...host().querySelectorAll(selector)].map(element => element.textContent?.replace(/\s+/g, ' ').trim());
  const one = (value: number) => formatNumber(value, 1);
  /** Its separator as `texts()` gives it: a space of some kind in many languages. */
  const whole = (value: number) => formatNumber(value, 0).replace(/\s/g, ' ');

  beforeEach(() => options.set({}));

  const setup = (initial: IPathUpdateWithPath[]) => {
    live = new Subject();
    streams = new FakeWidgetData({ devices: { initial, live$: live } });
    TestBed.configureTestingModule({
      providers: [
        { provide: WidgetDataDirective, useValue: streams },
        { provide: WidgetRuntimeDirective, useValue: { options } },
        { provide: UnitsService, useValue: units }
      ]
    });
    fixture = TestBed.createComponent(WidgetSolarChargerComponent);
    fixture.componentRef.setInput('id', 'w-solar-1');
    fixture.componentRef.setInput('type', 'widget-solar-charger');
    fixture.componentRef.setInput('theme', {});
    fixture.detectChanges();
  };
  const push = (...updates: IPathUpdateWithPath[]) => {
    updates.forEach(item => live.next(item));
    fixture.detectChanges();
  };

  it('shows the panels, the power, the battery, the yields and the load', () => {
    setup([
      update('sc1.name', 'Bimini'), update('sc1.chargingMode', 'bulk'),
      update('sc1.panelVoltage', 24.1), update('sc1.panelCurrent', 8.3), update('sc1.panelPower', 198),
      update('sc1.voltage', 13.8), update('sc1.current', 12), update('sc1.temperature', 38.5),
      update('sc1.yieldToday', 1.2), update('sc1.yieldYesterday', 2.4),
      update('sc1.load', 'on'), update('sc1.loadCurrent', 1.5)
    ]);
    expect(texts('widget-title')).toEqual(['Bimini']);
    expect(texts('.chip')).toEqual(['Bulk']);
    expect(texts('.node .side-strong')).toEqual([`${one(24.1)}V`, `${one(12)}A`]);
    expect(texts('.node .muted')).toEqual([`${one(8.3)}A · 198W`, `${one(13.8)}V · ${one(38.5)}°C`]);
    expect(texts('.big')).toEqual(['198W']);
    expect(texts('.yval')).toEqual([`${one(1.2)}kWh`, `${one(2.4)}kWh`]);
    expect([...host().querySelectorAll<HTMLElement>('.ybar span')].map(bar => bar.style.width)).toEqual(['50%', '100%']);
    expect(texts('.details')).toEqual([`Load On · ${one(1.5)}A`]);
  });

  it('keeps zeros visible, and works out the power', () => {
    setup(['voltage', 'current', 'temperature', 'panelVoltage', 'panelCurrent', 'load', 'loadCurrent'].map(key => update(`sc1.${key}`, 0)));
    expect(texts('.big')).toEqual(['0W']);
    expect(texts('.node .muted')).toEqual([`${one(0)}A · 0W`, `${one(0)}V · ${one(0)}°C`]);
    expect(texts('.details')).toEqual([`Load Off · ${one(0)}A`]);
  });

  it('shows the load in the word the unit sends when it is not on or off', () => {
    setup([update('sc1.load.state', 'auto')]);
    expect(texts('.details')).toEqual(['Load auto']);
  });

  it('reads the paths of Renogy controllers', () => {
    setup([
      update('a.controller.panelVoltage', 24.1), update('a.controller.panelCurrent', 10), update('a.controller.current', 12),
      update('b.solar.power', 512), update('b.charge.status', 'float')
    ]);
    expect(texts('.big')).toEqual(['241W', '512W']);
    expect(texts('.node .side-strong')[1]).toBe(`${one(12)}A`);
    expect(texts('.chip')).toEqual(['Float']);
  });

  it('shows the power to the battery for a unit that says nothing of its panels', () => {
    setup([update('sc1.power', 120)]);
    expect(texts('.big')).toEqual(['120W']);
  });

  it('goes to kW from 1000 W, but stays in watts beside the power of the array', () => {
    setup([update('sc1.panelPower', 1240)]);
    expect(texts('.big')).toEqual([`${formatNumber(1.24, 2)}kW`]);
    options.set({ solarCharger: { optionsById: { sc1: { arrayRatedPowerW: 1500 } } } });
    fixture.detectChanges();
    expect(texts('.big')).toEqual([`${whole(1240)}W`]);
    expect(texts('.node-power .muted')).toEqual([`of ${whole(1500)} W`]);
  });

  it('gives each reading the colour of its zone, and the stage the colour of the widget', () => {
    options.set({ color: 'blue' });
    setup([
      update('sc1.controllerMode', 'bulk'), update('sc1.panelPower', 900, States.Alarm), update('sc1.panelCurrent', 18, States.Warn),
      update('sc1.current', 30, States.Nominal), update('sc2.controllerMode', 'off')
    ]);
    const color = (selector: string) => host().querySelector<HTMLElement>(selector)?.style.color;
    expect(host().querySelector<HTMLElement>('.elec')?.style.getPropertyValue('--value-color')).toBe('var(--kip-blue-color)');
    expect(color('.big')).toBe('var(--kip-zone-alarm-color)');
    expect(color('.node .muted widget-value')).toBe('var(--kip-zone-warn-color)');
    expect([...host().querySelectorAll<HTMLElement>('.chip')].map(chip => chip.style.getPropertyValue('--chip-color')))
      .toEqual(['var(--value-color)', 'var(--kip-contrast-dim-color)']);
  });

  it('fills the arc against the power of the array, else today\'s peak', () => {
    options.set({ solarLayout: 'arc', solarCharger: { optionsById: { sc1: { arrayRatedPowerW: 400 } } } });
    setup([update('sc1.panelPower', 300), update('sc2.panelPower', 120)]);
    const fills = () => [...host().querySelectorAll('.arc-value')].map(arc => arc.getAttribute('stroke-dasharray'));
    fixture.detectChanges();
    expect(fills()).toEqual(['75 100', '100 100']);
    push(update('sc2.panelPower', 60));
    expect(fills()).toEqual(['75 100', '50 100']);
    expect(texts('.arc-text .muted')).toEqual(['of 400 W', 'peak 120 W']);
    expect(host().querySelector('.flow')).toBeNull();
  });

  it('follows the selection, one entry per id, and counts only what it shows for the staleness', () => {
    options.set({ solarCharger: { trackedDevices: [{ id: 'sc1', source: 'a', key: 'sc1||a' }, { id: 'sc1', source: 'b', key: 'sc1||b' }] } });
    setup([update('sc1.voltage', 14), update('sc2.voltage', 14), update('sc1.name', 'Bimini'), update('sc1.unsupportedMetric', 1)]);
    expect(texts('widget-title')).toEqual(['Bimini']);
    const used = (path: string) => streams.used.get(`${ROOT}.${path}`);
    expect([used('sc1.voltage'), used('sc2.voltage'), used('sc1.name'), used('sc1.unsupportedMetric')]).toEqual([true, false, false, false]);
    options.set({});
    fixture.detectChanges();
    expect(texts('.name')).toEqual(['Bimini', 'Solar sc2']);
  });

  it('says so when there is no unit', () => {
    setup([update('power', 1), update('power.generated.today', 42)]);
    expect(host().querySelector('.elec-empty')).not.toBeNull();
  });

  describe('stale data', () => {
    const masked = () => [...host().querySelectorAll('.kip-stale-mask')]
      .map(element => ['erow', 'arc-dial', 'node', 'chip'].find(name => element.classList.contains(name)) ?? 'value');

    it('masks a stale reading, then its box, then the unit', () => {
      setup([
        update('sc1.panelVoltage', 24), update('sc1.panelCurrent', 8), update('sc1.panelPower', 190),
        update('sc1.current', 12), update('sc1.voltage', 13.8)
      ]);
      push(stale('sc1.voltage', 13.8));
      expect(texts('.kip-stale-mask')).toEqual([`${one(13.8)}V`]);
      push(stale('sc1.current', 12));
      expect(masked()).toEqual(['node']);
      push(stale('sc1.panelVoltage', 24), stale('sc1.panelCurrent', 8), stale('sc1.panelPower', 190));
      expect(masked()).toEqual(['erow']);
      expect(texts('.big')).toEqual(['190W']);
    });

    it('masks the arc and its number together, not the stage', () => {
      options.set({ solarLayout: 'arc' });
      setup([update('sc1.panelPower', 190), update('sc1.chargingMode', 'bulk'), update('sc1.panelVoltage', 24)]);
      push(stale('sc1.panelPower', 190));
      // And the power in the box of the panels.
      expect(masked()).toEqual(['arc-dial', 'value']);
    });

    it('keeps the stale power of the panels rather than show the one to the battery', () => {
      setup([update('sc1.panelPower', 190), update('sc1.power', 150)]);
      push(stale('sc1.panelPower', 190));
      expect(texts('.big')).toEqual(['190W']);
      expect(host().querySelector('.big')?.closest('.kip-stale-mask')).not.toBeNull();
    });
  });
});
