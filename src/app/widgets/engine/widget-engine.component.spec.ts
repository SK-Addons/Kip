import { SvgDialGaugeComponent } from '../../widget-kit/gauges/svg-dial-gauge/svg-dial-gauge.component';
import { By } from '@angular/platform-browser';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { BehaviorSubject, Subject } from 'rxjs';
import { ENGINE_ICONS } from './engine-icons';
import { WidgetEngineComponent } from './widget-engine.component';
import { PATHS } from './widget-engine.config';
import type { IPathUpdateWithPath } from '../../core/data/data.service';
import { WidgetDataDirective } from '../../widget-kit/runtime/widget-data.directive';
import { FakeWidgetData } from '../../../test-helpers/fake-widget-data';
import { WidgetRuntimeDirective } from '../../widget-kit/runtime/widget-runtime.directive';
import { UnitsService } from '../../core/data/units.service';
import { type INotification, NotificationsService } from '../../core/notifications/notifications.service';
import { States } from '../../core/interfaces/signalk-interfaces';
import { formatNumber } from '../../widget-kit/text/number-format.util';

describe('WidgetEngineComponent', () => {
  let fixture: ComponentFixture<WidgetEngineComponent>;
  let live: Subject<IPathUpdateWithPath>;
  let streams: FakeWidgetData;
  let notifications: BehaviorSubject<INotification[]>;

  const options = {
    color: 'blue',
    ignoreZones: false,
    engineLayout: 'classic' as string,
    engineMaxRpm: 4000,
    engineShowBar: true as boolean | undefined,
    engineShowNeedle: true as boolean | undefined,
    engineNeedleStyle: 'floating' as string | undefined,
    engine: { trackedDevices: [] as { id: string }[] }
  };

  const meta: Record<string, unknown> = {};
  const userUnits = { Temperature: 'celsius', Pressure: 'bar', Flow: 'l/h' };
  /** Signal K metadata arriving after the values: the path's update arrives again with it. */
  const setMeta = (path: string, value: unknown) => {
    meta[path] = value;
    streams.metaChanged(path);
  };
  const units = {
    convertToUnit: (unit: string, v: number) => {
      switch (unit) {
        case 'bar': return v / 100000;
        case 'psi': return v / 6894.757;
        case 'fahrenheit': return (v - 273.15) * 1.8 + 32;
        case 'celsius': return v - 273.15;
        case 'l/h': return v * 3600000;
        case 'g/h': return v * 3600000 / 3.785411784;
        case 'rpm': return v * 60;
        case 'Hours': return v / 3600;
        case 'percent': return v * 100;
        default: return v;
      }
    },
    getDefaults: () => ({ ...userUnits }),
    getSymbol: (unit: string) => ({ celsius: '°C', fahrenheit: '°F', percent: '%', Hours: 'h', liter: 'L', gallon: 'gal' } as Record<string, string>)[unit] ?? unit,
  };
  const { pathUpdate: update, staleUpdate } = FakeWidgetData;
  const alarm = (path: string, state: string, context = 'self'): INotification =>
    ({ context, path, value: { state, method: [], message: '', timestamp: '2026-01-01T00:00:00Z' } }) as unknown as INotification;
  const portFull = [
    update('self.propulsion.port.revolutions', 2150 / 60),
    update('self.propulsion.port.oilPressure', 380000),
    update('self.propulsion.port.temperature', 273.15 + 96, States.Warn),
    update('self.propulsion.port.alternatorVoltage', 14.2),
    update('self.propulsion.port.fuel.rate', 6.4 / 3600000),
    update('self.propulsion.port.runTime', 1284.6 * 3600),
  ];

  const create = async (initial: IPathUpdateWithPath[], alarms: INotification[] = []) => {
    live = new Subject<IPathUpdateWithPath>();
    notifications = new BehaviorSubject<INotification[]>(alarms);
    streams = new FakeWidgetData({ devices: { initial, live$: live.asObservable() } }, path => meta[path] ?? null);
    await TestBed.configureTestingModule({
      imports: [WidgetEngineComponent],
      providers: [
        { provide: WidgetDataDirective, useValue: streams },
        { provide: WidgetRuntimeDirective, useValue: { options: () => options } },
        { provide: UnitsService, useValue: units },
        { provide: NotificationsService, useValue: { observeNotifications: () => notifications.asObservable() } },
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(WidgetEngineComponent);
    fixture.componentRef.setInput('id', 'w-engine');
    fixture.componentRef.setInput('type', 'widget-engine');
    fixture.componentRef.setInput('theme', {});
    fixture.detectChanges();
  };
  const host = () => fixture.nativeElement as HTMLElement;
  const push = (...updates: IPathUpdateWithPath[]) => {
    updates.forEach(item => live.next(item));
    fixture.detectChanges();
  };
  const texts = (selector: string) => [...host().querySelectorAll(selector)].map(element => element.textContent?.replace(/\s+/g, ' ').trim());
  const dials = () => fixture.debugElement.queryAll(By.directive(SvgDialGaugeComponent)).map(element => element.componentInstance as SvgDialGaugeComponent);
  const dial = (label: string) => dials().find(shown => shown.label() === label)!;
  const tach = () => dial('RPM × 1000');
  /** The text, unit and colour of a dial's value, as drawn. */
  const drawn = (label: string) => {
    const svg = [...host().querySelectorAll('svg-dial-gauge svg')].find(shown => shown.querySelector('.label')?.textContent === label)!;
    const value = svg.querySelector('.value')!;
    return { text: value.textContent, unit: svg.querySelector('.value-unit')!.textContent?.trim(), color: value.getAttribute('fill') };
  };
  const lamps = () => [...host().querySelectorAll<SVGElement>('.lamp')].map(lamp => {
    const drawn = lamp.querySelector('path')!.getAttribute('d');
    const kind = Object.entries(ENGINE_ICONS).find(([, parts]) => parts[0].d === drawn)![0];
    return [kind, lamp.style.color];
  });
  const lampKinds = () => lamps().map(([kind]) => kind);
  const color = (state: string) => `var(--kip-zone-${state}-color)`;
  const WIDGET_COLOR = 'var(--value-color)';

  beforeEach(() => {
    TestBed.resetTestingModule();
    options.engineLayout = 'classic';
    options.ignoreZones = false;
    options.engineShowBar = true;
    options.engineShowNeedle = true;
    options.engineNeedleStyle = 'floating';
    options.engine.trackedDevices = [];
    options.engineMaxRpm = 4000;
    Object.assign(userUnits, { Temperature: 'celsius', Pressure: 'bar', Flow: 'l/h' });
    for (const k of Object.keys(meta)) delete meta[k];
  });

  const recreate = async (initial: IPathUpdateWithPath[], alarms: INotification[] = []) => {
    TestBed.resetTestingModule();
    await create(initial, alarms);
  };
  const P = 'self.propulsion.port';
  const S = 'self.propulsion.starboard';
  const ALL_READINGS = ['revolutions', 'oilPressure', 'temperature', 'alternatorVoltage', 'fuel.rate', 'runTime'];

  it('shows the readings of an engine in display units', async () => {
    await create(portFull);
    expect(PATHS).toMatchObject({ devices: { path: 'self.propulsion.*' } });
    expect(streams.observed).toEqual(['devices']);
    expect(drawn('RPM × 1000').text).toBe(formatNumber(2150, 0));
    expect(tach().reading().value).toBeCloseTo(2.15);
    expect(texts('.hours')).toEqual([`${formatNumber(1284.6, 1)}h`]);
    expect(dials().filter(shown => shown !== tach()).map(shown => shown.label()).map(label => [label, ...Object.values(drawn(label))])).toEqual([
      ['Oil', formatNumber(3.8, 1), 'bar', WIDGET_COLOR], ['Coolant', '96', '°C', color('warn')],
      ['Volts', formatNumber(14.2, 1), 'V', WIDGET_COLOR], ['Fuel', formatNumber(6.4, 1), 'l/h', WIDGET_COLOR]
    ]);
    expect(host().querySelector<HTMLElement>('.elec')!.style.getPropertyValue('--value-color')).toBe('var(--kip-blue-color)');
  });

  it('takes the units of the user that suit an engine, else its own', async () => {
    Object.assign(userUnits, { Temperature: 'fahrenheit', Pressure: 'psi', Flow: 'g/min' });
    await create(portFull);
    expect(['Oil', 'Coolant', 'Fuel'].map(label => [drawn(label).text, drawn(label).unit, dial(label).max()])).toEqual([
      ['55', 'psi', 100], ['205', '°F', 250], [formatNumber(1.7, 1), 'g/h', 5]
    ]);
    Object.assign(userUnits, { Temperature: 'kelvin', Pressure: 'mmHg', Flow: 'l/min' });
    await recreate(portFull);
    expect(['Oil', 'Coolant', 'Fuel'].map(label => drawn(label).unit)).toEqual(['bar', '°C', 'l/h']);
  });

  it('names several engines: display name of Signal K, else label, else id; in natural order', async () => {
    meta[`${S}.revolutions`] = { displayName: 'Generator' };
    await create([
      ...portFull, update(`${P}.label`, 'Main'), update(`${S}.revolutions`, 30),
      update('self.propulsion.10.revolutions', 30), update('self.propulsion.2.revolutions', 30)
    ]);
    expect(texts('.engine-head')).toEqual(['Engine 2', 'Engine 10', 'Main', 'Generator']);
    expect(texts('widget-title')[0]).toContain('Engines');
  });

  it('names a single engine in the title only', async () => {
    await create(portFull);
    expect(texts('.engine-head')).toEqual([]);
    expect(texts('widget-title')[0]).toContain('Port');
  });

  it('leaves out what the engine does not send, and keeps "--" for what has no value now', async () => {
    await create([update('self.propulsion.main.revolutions', 30), update('self.propulsion.main.temperature', 350)]);
    expect(dials().map(shown => shown.label()).sort()).toEqual(['Coolant', 'RPM × 1000']);
    push(update('self.propulsion.main.temperature', null), update('self.propulsion.main.revolutions', null));
    expect(['Coolant', 'RPM × 1000'].map(label => drawn(label).text)).toEqual(['--', '--']);
  });

  it('shows the selected engines only, and counts their readings only for the staleness', async () => {
    options.engine.trackedDevices = [{ id: 'starboard' }];
    await create([...portFull, update(`${S}.revolutions`, 35), update(`${S}.label`, 'Stbd'), update(`${S}.transmission.gear`, 'forward')]);
    expect(texts('widget-title')[0]).toContain('Stbd');
    expect([...streams.used].filter(([, used]) => used).map(([path]) => path)).toEqual([`${S}.revolutions`]);
  });

  it('gives each of several engines its first three readings on the classic layout', async () => {
    await create([
      ...portFull, update(`${S}.revolutions`, 35), update(`${S}.temperature`, 350), update(`${S}.alternatorVoltage`, 14), update(`${S}.fuel.rate`, 1e-6)
    ]);
    const labels = [...host().querySelectorAll('.classic-col')].map(column => [...column.querySelectorAll('.small-dial svg')]
      .map(shown => shown.getAttribute('aria-label')!.split(' ')[0]));
    expect(labels).toEqual([['Oil', 'Coolant', 'Volts'], ['Coolant', 'Volts', 'Fuel']]);
  });

  it('applies the bar, needle and needle style to every classic dial', async () => {
    options.engineShowBar = false;
    options.engineNeedleStyle = 'cursor';
    await create(portFull);
    expect(dials().length).toBe(5);
    expect(dials().every(shown => !shown.showBar() && shown.showNeedle() && shown.needleStyle() === 'cursor')).toBe(true);
  });

  it('keeps the bar and the floating needle on a widget saved before these options', async () => {
    options.engineShowBar = options.engineShowNeedle = options.engineNeedleStyle = undefined;
    await create(portFull);
    expect([tach().showBar(), tach().showNeedle(), tach().needleStyle()]).toEqual([true, true, 'floating']);
  });

  describe('alarms', () => {
    const oilAlarm = alarm('notifications.propulsion.port.lowOilPressure', 'alarm');

    it('shows an alarm on its reading, else as a lamp; not those that only inform, are over, or of another boat', async () => {
      const alarms = [
        alarm('notifications.propulsion.port.checkEngine', 'warn'), oilAlarm,
        alarm('notifications.propulsion.port.preheatIndicator', 'alert'), alarm('notifications.propulsion.port.overTemperature', 'normal'),
        alarm('notifications.propulsion.port.lowCoolantLevel', 'alarm', 'vessels.urn:mrn:imo:mmsi:123456789')
      ];
      await create(portFull, alarms);
      expect(lamps()).toEqual([['engine', color('warn')]]);
      expect(drawn('Oil').color).toBe(color('alarm'));
      // Without an oil sender, the oil alarm needs its lamp.
      await recreate([update(`${P}.revolutions`, 30), update(`${P}.temperature`, 350)], alarms);
      expect(lampKinds()).toEqual(['oil', 'engine']);
    });

    it('shows the zones and alarms of the readings the compact layout leaves out as lamps', async () => {
      options.engineLayout = 'compact';
      await create(portFull, [oilAlarm]);
      expect(lamps()).toEqual([['oil', color('alarm')], ['temp', color('warn')]]);
    });

    it.each(['classic', 'dial', 'columns', 'compact'])('shows an alarm even when zones are ignored (%s)', async layout => {
      options.ignoreZones = true;
      options.engineLayout = layout;
      await create(portFull, [oilAlarm]);
      expect(lampKinds()).toEqual(layout === 'compact' ? ['oil'] : []);
      const colors = layout === 'classic' ? [drawn('Oil').color, drawn('Coolant').color]
        : [...host().querySelectorAll<HTMLElement>('widget-value.value')].slice(0, 2).map(value => value.style.color);
      if (layout !== 'compact') expect(colors).toEqual([color('alarm'), layout === 'classic' ? WIDGET_COLOR : '']);
    });

    it('passes the zone of a hidden load to the engine lamp; shown, the load does not stand for the engine alarms', async () => {
      const loaded = [...portFull, update(`${P}.engineLoad`, 0.98, States.Alarm)];
      await create(loaded);
      expect(lamps()).toEqual([['engine', color('alarm')]]);
      options.engineLayout = 'dial';
      await recreate(loaded);
      expect(lamps()).toEqual([]);
      await recreate(loaded, [alarm('notifications.propulsion.port.checkEngine', 'warn')]);
      expect(lamps()).toEqual([['engine', color('warn')]]);
    });

    it('follows the notifications', async () => {
      await create(portFull);
      notifications.next([alarm('notifications.propulsion.port.checkEngine', 'alarm')]);
      fixture.detectChanges();
      expect(lamps()).toEqual([['engine', color('alarm')]]);
      notifications.next([]);
      fixture.detectChanges();
      expect(lamps()).toEqual([]);
    });
  });

  describe('coolant', () => {
    it('shows coolantTemperature in place of temperature once the engine sends it, even stale', async () => {
      meta[`${P}.coolantTemperature`] = { displayScale: { lower: 273.15, upper: 373.15, type: 'linear' } };
      await create(portFull);
      expect(drawn('Coolant').text).toBe('96');
      push(update(`${P}.coolantTemperature`, 273.15 + 82));
      expect([drawn('Coolant').text, drawn('Coolant').color, dial('Coolant').max()]).toEqual(['82', WIDGET_COLOR, 100]);
      push(staleUpdate(`${P}.coolantTemperature`, 273.15 + 81));
      expect(drawn('Coolant').text).toBe('81');
    });
  });

  describe('scales', () => {
    it('ends the tachometer at the maximum of the options, with the zones up to it', async () => {
      options.engineMaxRpm = 3500;
      meta[`${P}.revolutions`] = { zones: [{ lower: 3000 / 60, upper: 4000 / 60, state: 'alarm' }] };
      await create(portFull);
      expect([tach().max(), tach().majorTicks().at(-1)]).toEqual([3.5, 3.5]);
      expect(tach().reading().zones).toEqual([{ lower: expect.closeTo(3), upper: expect.closeTo(4), state: 'alarm' }]);
    });

    it('blocks the revs at the end of the tachometer', async () => {
      options.engineMaxRpm = 2000;
      await create(portFull);
      expect(drawn('RPM × 1000').text).toBe(formatNumber(2000, 0));
      for (const layout of ['columns', 'compact']) {
        options.engineLayout = layout;
        await recreate(portFull);
        expect(texts('.rpm')).toEqual([`${formatNumber(2000, 0)}rpm`]);
      }
    });

    it('takes at least 1000 rpm, and 4000 without a maximum', async () => {
      options.engineMaxRpm = 500;
      await create(portFull);
      expect(tach().max()).toBe(1);
      options.engineMaxRpm = undefined as unknown as number;
      await recreate(portFull);
      expect(tach().max()).toBe(4);
    });

    it('takes the scale of Signal K for a dial, even when it comes after the values, else its own', async () => {
      await create(portFull);
      expect([dial('Oil').max(), dial('Coolant').min(), dial('Coolant').max(), dial('Volts').min(), dial('Volts').max()]).toEqual([6, 40, 120, 10, 16]);
      setMeta(`${P}.oilPressure`, { displayScale: { lower: 0, upper: 700000, type: 'linear' } });
      setMeta(`${P}.revolutions`, { displayScale: { lower: 0, upper: 50, type: 'linear' } });
      fixture.detectChanges();
      expect([dial('Oil').max(), tach().max()]).toEqual([7, 3]);
      expect(dial('Oil').majorTicks()).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    });

    it('shows the true number past the end of its own scale, and blocks it at the end of the one of Signal K', async () => {
      await create([update(`${P}.revolutions`, 30), update(`${P}.temperature`, 273.15 + 135)]);
      expect([drawn('Coolant').text, dial('Coolant').max()]).toEqual(['135', 120]);
      setMeta(`${P}.temperature`, { displayScale: { lower: 273.15, upper: 373.15, type: 'linear' } });
      fixture.detectChanges();
      expect(drawn('Coolant').text).toBe('100');
    });

    it('takes the scale of a 24 V system for its voltage', async () => {
      await create([update(`${P}.revolutions`, 30), update(`${P}.alternatorVoltage`, 27)]);
      expect([dial('Volts').min(), dial('Volts').max()]).toEqual([20, 32]);
    });

    it('grows the fuel dial with the highest rate seen, and keeps it when the rate falls', async () => {
      await create(portFull);
      push(update(`${P}.fuel.rate`, 30 / 3600000));
      push(update(`${P}.fuel.rate`, 5 / 3600000));
      expect([drawn('Fuel').text, dial('Fuel').max()]).toEqual([formatNumber(5, 1), 40]);
    });

    it('does not make the scales again for a new value', async () => {
      meta[`${P}.revolutions`] = { zones: [{ lower: 3000 / 60, upper: 3500 / 60, state: 'alarm' }] };
      await create(portFull);
      const before = [tach().majorTicks(), tach().reading().zones, dial('Oil').majorTicks()];
      push(update(`${P}.revolutions`, 2200 / 60), update(`${P}.oilPressure`, 390000));
      expect(drawn('Oil').text).toBe(formatNumber(3.9, 1));
      [tach().majorTicks(), tach().reading().zones, dial('Oil').majorTicks()].forEach((part, i) => expect(part).toBe(before[i]));
    });

    it('draws the zones of the revs on their bar', async () => {
      options.engineLayout = 'columns';
      meta[`${P}.revolutions`] = { zones: [{ lower: 3000 / 60, state: 'alarm' }] };
      await create(portFull);
      const bar = host().querySelector('.rpm-bar')!;
      const { left, width, background } = bar.querySelector('b')!.style;
      expect([left, width, background]).toEqual(['75%', '25%', color('alarm')]);
      expect(bar.querySelector('i')!.style.width).toBe('53.75%');
    });
  });

  describe('stale data', () => {
    const masked = () => [...host().querySelectorAll('.kip-stale-mask')].map(element => element.className.split(' ').find(name => !name.startsWith('kip-')));

    it('keeps the last value of a stale reading under its mask, one for its label and value', async () => {
      options.engineLayout = 'columns';
      await create(portFull);
      push(staleUpdate(`${P}.oilPressure`, 350000), staleUpdate(`${P}.revolutions`, 30));
      expect(texts('.reading-row')[0]).toContain(formatNumber(3.5, 1));
      expect(texts('.rpm')).toEqual([`${formatNumber(1800, 0)}rpm`]);
      expect(masked()).toEqual(['rpm', 'rpm-bar', 'reading-row']);
      push(update(`${P}.oilPressure`, 360000), update(`${P}.revolutions`, 30));
      expect(masked()).toEqual([]);
    });

    it('shows one mask on an engine whose readings are all stale', async () => {
      for (const [layout, container] of [['classic', 'classic-col'], ['dial', 'dial-col'], ['columns', 'col'], ['compact', 'compact-row']]) {
        options.engineLayout = layout;
        await recreate([...portFull, update(`${S}.revolutions`, 30)]);
        push(...ALL_READINGS.map(key => staleUpdate(`${P}.${key}`, 1)));
        expect(masked()).toEqual([container]);
      }
    });

    it('leaves a lit lamp out of the masks', async () => {
      for (const layout of ['classic', 'dial', 'columns', 'compact']) {
        options.engineLayout = layout;
        await recreate(portFull, [alarm('notifications.propulsion.port.checkEngine', 'warn')]);
        push(...ALL_READINGS.map(key => staleUpdate(`${P}.${key}`, 1)));
        expect(host().querySelector('.lamp')!.closest('.kip-stale-mask')).toBeNull();
        expect(masked().length).toBeGreaterThan(0);
      }
    });

    it('lights the lamp of a stale reading in alarm: the mask hides its colour', async () => {
      options.engineLayout = 'columns';
      await create(portFull, [alarm('notifications.propulsion.port.lowOilPressure', 'alarm')]);
      expect(lampKinds()).toEqual([]);
      push(staleUpdate(`${P}.oilPressure`, 350000));
      expect(lampKinds()).toEqual(['oil']);
      push(update(`${P}.oilPressure`, 360000));
      expect(lampKinds()).toEqual([]);
    });
  });
});
