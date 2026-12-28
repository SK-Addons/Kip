import { SvgDialGaugeComponent } from '../../widget-kit/gauges/svg-dial-gauge/svg-dial-gauge.component';
import { By } from '@angular/platform-browser';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { BehaviorSubject, Subject } from 'rxjs';
import { WidgetEngineComponent } from './widget-engine.component';
import { PATHS } from './widget-engine.config';
import { IPathUpdateWithPath, FRESH_STALENESS } from '../../core/data/data.service';
import { WidgetDataDirective } from '../../core/widget/widget-data.directive';
import { FakeWidgetData } from '../../../test-helpers/fake-widget-data';
import { WidgetRuntimeDirective } from '../../core/widget/widget-runtime.directive';
import { UnitsService } from '../../core/data/units.service';
import { INotification, NotificationsService } from '../../core/notifications/notifications.service';
import { States, TState } from '../../core/interfaces/signalk-interfaces';
import type { ITheme } from '../../core/theme/theme.service';
import type { EngineView } from './widget-engine.types';

describe('WidgetEngineComponent', () => {
  let fixture: ComponentFixture<WidgetEngineComponent>;
  let component: WidgetEngineComponent;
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
  let flowUnit = 'l/h';
  /** Signal K metadata arriving after the values: the path's update arrives again with it. */
  const setMeta = (path: string, value: unknown) => {
    meta[path] = value;
    streams.metaChanged(path);
  };
  const units = {
    convertToUnit: (unit: string, v: number) => {
      switch (unit) {
        case 'bar': return v / 100000;
        case 'celsius': return v - 273.15;
        case 'l/h': return v * 3600000;
        case 'g/h': return v * 3600000 / 3.785411784;
        case 'rpm': return v * 60;
        case 'Hours': return v / 3600;
        case 'percent': return v * 100;
        default: return v;
      }
    },
    getDefaults: () => ({ Temperature: 'celsius', Pressure: 'bar', Flow: flowUnit }),
    getSymbol: (unit: string) => ({ celsius: '°C', percent: '%', Hours: 'h', liter: 'L', gallon: 'gal' } as Record<string, string>)[unit] ?? unit,
  };
  const theme = {
    contrast: '#fff', contrastDim: '#aaa', contrastDimmer: '#555',
    blue: '#4c9bff', blueDim: '#6fa2e4', blueDimmer: '#253e5f',
    zoneNominal: '#4c9bff', zoneAlert: '#f2c230', zoneWarn: '#ff8a3d', zoneAlarm: '#f0524d', zoneEmergency: '#ff2d2d'
  } as unknown as ITheme;

  const update = (path: string, value: unknown, state: TState = States.Normal): IPathUpdateWithPath => ({
    path,
    update: { data: { value, timestamp: new Date('2026-01-01T00:00:00Z') }, state, staleness: FRESH_STALENESS, meta: null }
  });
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
    component = fixture.componentInstance;
    fixture.componentRef.setInput('id', 'w-engine');
    fixture.componentRef.setInput('type', 'widget-engine');
    fixture.componentRef.setInput('theme', theme);
    fixture.detectChanges();
  };
  const views = () => (component as unknown as { views: () => EngineView[] }).views();

  beforeEach(() => {
    TestBed.resetTestingModule();
    options.engineLayout = 'classic';
    options.ignoreZones = false;
    options.engineShowBar = true;
    options.engineShowNeedle = true;
    options.engineNeedleStyle = 'floating';
    options.engine.trackedDevices = [];
    options.engineMaxRpm = 4000;
    flowUnit = 'l/h';
    for (const k of Object.keys(meta)) delete meta[k];
  });

  it('observes the propulsion tree and converts readings to display units', async () => {
    await create(portFull);
    expect(PATHS).toMatchObject({ devices: { path: 'self.propulsion.*' } });
    expect(streams.observed).toContain('devices');
    const [v] = views();
    expect(v.name).toBe('Port');
    expect(v.rpmText).toBe((2150).toLocaleString());
    expect(v.hoursText).toBe(`${(1284.6).toLocaleString(undefined, { minimumFractionDigits: 1 })} h`);
    expect(v.readings.find(r => r.kind === 'oil')!.valueColor).toBe(theme.blue);
    expect(v.readings.map(r => [r.kind, r.valueText, r.unit])).toEqual([
      ['oil', '3.8', 'bar'], ['temp', '96', '°C'], ['volts', '14.2', 'V'], ['fuel', '6.4', 'l/h']
    ]);
  });

  it('names an engine from its Signal K display name, then its label, then its id', async () => {
    meta['self.propulsion.starboard.revolutions'] = { displayName: 'Generator' };
    await create([...portFull, update('self.propulsion.port.label', 'Main'), update('self.propulsion.starboard.revolutions', 30), update('self.propulsion.0.revolutions', 30)]);
    expect(views().map(v => v.name)).toEqual(['Engine 0', 'Main', 'Generator']);
  });

  it('shows engine names only when there is more than one engine; the title names a single engine', async () => {
    await create(portFull);
    expect((component as unknown as { showNames: () => boolean }).showNames()).toBe(false);
    expect((component as unknown as { displayLabel: () => string }).displayLabel()).toBe('Port');
    TestBed.resetTestingModule();
    await create([...portFull, update('self.propulsion.starboard.revolutions', 30)]);
    expect((component as unknown as { showNames: () => boolean }).showNames()).toBe(true);
    expect((component as unknown as { displayLabel: () => string }).displayLabel()).toBe('Engines');
  });

  it('hides readings the engine does not publish', async () => {
    await create([update('self.propulsion.main.revolutions', 30), update('self.propulsion.main.temperature', 350)]);
    expect(views()[0].readings.map(r => r.kind)).toEqual(['temp']);
  });

  it('colours a reading in a zone with the zone colour', async () => {
    await create(portFull);
    const [v] = views();
    const temp = v.readings.find(r => r.kind === 'temp')!;
    expect(temp.state).toBe(States.Warn);
    expect(temp.valueColor).toBe(theme.zoneWarn);
    expect(v.readings.find(r => r.kind === 'oil')!.valueColor).toBe(theme.blue);
    expect(v.lamps).toEqual([]);
  });

  it('lights a lamp only for an active alarm with no reading on the layout', async () => {
    const alarms = [
      alarm('notifications.propulsion.port.checkEngine', 'warn'),
      alarm('notifications.propulsion.port.lowOilPressure', 'alarm'),
      alarm('notifications.propulsion.port.preheatIndicator', 'alert'),
      alarm('notifications.propulsion.port.overTemperature', 'normal'),
      // Another vessel's engine lights nothing here.
      alarm('notifications.propulsion.port.lowCoolantLevel', 'alarm', 'vessels.urn:mrn:imo:mmsi:123456789'),
    ];
    // Oil is shown as a dial, so its alarm shows there; check engine has no reading, so it gets a lamp.
    await create(portFull, alarms);
    let [v] = views();
    expect(v.lamps.map(l => l.kind)).toEqual(['engine']);
    expect(v.lamps[0].color).toBe(theme.zoneWarn);
    expect(v.readings.find(r => r.kind === 'oil')!.valueColor).toBe(theme.zoneAlarm);

    // An engine with only a temperature sender: the oil alarm needs its lamp.
    TestBed.resetTestingModule();
    await create([update('self.propulsion.port.revolutions', 30), update('self.propulsion.port.temperature', 350)], alarms);
    [v] = views();
    expect(v.lamps.map(l => l.kind)).toEqual(['oil', 'engine']);
  });

  it('compact layout shows no readings, so every active alarm is a lamp', async () => {
    options.engineLayout = 'compact';
    await create(portFull, [alarm('notifications.propulsion.port.overTemperature', 'warn')]);
    const [v] = views();
    expect(v.readings).toEqual([]);
    expect(v.lamps.map(l => l.kind)).toEqual(['temp']);
  });

  it('compact layout turns a zone on a hidden reading into its lamp', async () => {
    options.engineLayout = 'compact';
    await create(portFull);
    const [v] = views();
    expect(v.lamps.map(l => l.kind)).toEqual(['temp']);
    expect(v.lamps[0].color).toBe(theme.zoneWarn);
  });

  it('shows only the tracked engines, and all discovered ones when none are tracked', async () => {
    const twin = [...portFull, update('self.propulsion.starboard.revolutions', 35)];
    await create(twin);
    expect(views().map(v => v.id)).toEqual(['port', 'starboard']);

    TestBed.resetTestingModule();
    options.engine.trackedDevices = [{ id: 'starboard' }];
    await create(twin);
    expect(views().map(v => v.id)).toEqual(['starboard']);
  });

  it('reports a path unused when its engine is outside the selection or its key is not read', async () => {
    options.engine.trackedDevices = [{ id: 'starboard' }];
    await create([
      ...portFull,
      update('self.propulsion.starboard.revolutions', 35),
      update('self.propulsion.starboard.transmission.gear', 'forward'),
    ]);
    expect(streams.used.get('self.propulsion.starboard.revolutions')).toBe(true);
    expect(streams.used.get('self.propulsion.port.revolutions')).toBe(false);
    expect(streams.used.get('self.propulsion.starboard.transmission.gear')).toBe(false);
  });

  it('applies a descriptive path but reports it unused: its staleness does not count', async () => {
    await create([...portFull, update('self.propulsion.port.label', 'Main')]);
    expect(views()[0].name).toBe('Main');
    expect(streams.used.get('self.propulsion.port.label')).toBe(false);
    expect(streams.used.get('self.propulsion.port.runTime')).toBe(true);
  });

  it('reports every engine path it reads as used when no engine is selected', async () => {
    await create([...portFull, update('self.propulsion.starboard.revolutions', 35)]);
    expect(streams.used.get('self.propulsion.port.oilPressure')).toBe(true);
    expect(streams.used.get('self.propulsion.starboard.revolutions')).toBe(true);
  });

  it('shows up to three small dials per engine when several engines share the classic tile', async () => {
    await create([
      ...portFull,
      update('self.propulsion.starboard.revolutions', 35),
      update('self.propulsion.starboard.temperature', 350),
      update('self.propulsion.starboard.alternatorVoltage', 14),
      update('self.propulsion.starboard.fuel.rate', 1e-6),
    ]);
    const [port, stbd] = views();
    // Port reports all four: the first three. Starboard has no oil sender, so fuel takes the slot.
    expect(port.readings.map(r => r.kind)).toEqual(['oil', 'temp', 'volts']);
    expect(stbd.readings.map(r => r.kind)).toEqual(['temp', 'volts', 'fuel']);
  });

  it('applies the classic dial bar, needle and needle style to the tachometer and every small dial', async () => {
    options.engineShowBar = false;
    options.engineNeedleStyle = 'cursor';
    await create(portFull);
    const dials = fixture.debugElement.queryAll(By.directive(SvgDialGaugeComponent)).map(d => d.componentInstance as SvgDialGaugeComponent);
    expect(dials.length).toBeGreaterThan(1);
    for (const dial of dials) {
      expect(dial.showBar()).toBe(false);
      expect(dial.showNeedle()).toBe(true);
      expect(dial.needleStyle()).toBe('cursor');
    }
  });

  it('keeps the classic look (bar and floating needle) on a widget saved before these options', async () => {
    options.engineShowBar = undefined;
    options.engineShowNeedle = undefined;
    options.engineNeedleStyle = undefined;
    await create(portFull);
    const dial = fixture.debugElement.query(By.directive(SvgDialGaugeComponent)).componentInstance as SvgDialGaugeComponent;
    expect([dial.showBar(), dial.showNeedle(), dial.needleStyle()]).toEqual([true, true, 'floating']);
  });

  it('ignores zones on readings when ignoreZones is set', async () => {
    options.ignoreZones = true;
    await create(portFull);
    const [v] = views();
    expect(v.readings.every(r => !r.state)).toBe(true);
    expect(v.readings.find(r => r.kind === 'temp')!.valueColor).toBe(theme.blue);
  });

  it('still shows an active alarm when ignoreZones is set, on every layout', async () => {
    options.ignoreZones = true;
    const alarms = [alarm('notifications.propulsion.port.lowOilPressure', 'alarm')];
    for (const layout of ['classic', 'dial', 'columns']) {
      TestBed.resetTestingModule();
      options.engineLayout = layout;
      await create(portFull, alarms);
      const [v] = views();
      const oil = v.readings.find(r => r.kind === 'oil')!;
      expect(oil.state).toBe(States.Alarm);
      expect(oil.valueColor).toBe(theme.zoneAlarm);
      expect(v.lamps).toEqual([]);
    }
    TestBed.resetTestingModule();
    options.engineLayout = 'compact';
    await create(portFull, alarms);
    // The temperature zone is ignored, the oil alarm still lights its lamp.
    expect(views()[0].lamps.map(l => l.kind)).toEqual(['oil']);
  });

  it('passes a zone on a hidden engine load to the engine lamp', async () => {
    await create([...portFull, update('self.propulsion.port.engineLoad', 0.98, States.Alarm)]);
    expect(views()[0].lamps.map(l => [l.kind, l.color])).toEqual([['engine', theme.zoneAlarm]]);
    TestBed.resetTestingModule();
    options.engineLayout = 'dial';
    await create([...portFull, update('self.propulsion.port.engineLoad', 0.98, States.Alarm)]);
    expect(views()[0].lamps).toEqual([]);
  });

  it('labels coolantTemperature as Coolant when the engine also publishes temperature', async () => {
    meta['self.propulsion.port.coolantTemperature'] = { displayScale: { lower: 273.15, upper: 273.15 + 100, type: 'linear' } };
    await create([...portFull, update('self.propulsion.port.coolantTemperature', 273.15 + 82)]);
    const temp = views()[0].readings.find(r => r.kind === 'temp')!;
    expect([temp.label, temp.valueText, temp.state, temp.scale?.max]).toEqual(['Coolant', '82', undefined, 100]);
  });

  it('shows the fuel rate per hour in the Flow unit family', async () => {
    flowUnit = 'g/min';
    await create(portFull);
    expect(views()[0].readings.find(r => r.kind === 'fuel')!.unit).toBe('g/h');
    TestBed.resetTestingModule();
    flowUnit = 'l/min';
    await create(portFull);
    expect(views()[0].readings.find(r => r.kind === 'fuel')!.unit).toBe('l/h');
  });

  it('ends the tachometer exactly at the maximum, with zones up to it', async () => {
    options.engineMaxRpm = 3500;
    meta['self.propulsion.port.revolutions'] = { zones: [{ lower: 3000 / 60, upper: 3500 / 60, state: 'alarm' }] };
    await create(portFull);
    const [v] = views();
    expect(v.rpmMaxK).toBe(3.5);
    expect(v.rpmDial.majorTicks[v.rpmDial.majorTicks.length - 1]).toBe(3.5);
    expect(v.rpmDial.highlights.map(h => [h.from, h.to])).toEqual([[3, 3.5]]);
  });

  it('clamps a tachometer maximum below 1000 rpm to 1000, and uses 4000 when missing', async () => {
    options.engineMaxRpm = 500;
    await create(portFull);
    expect(views()[0].rpmMaxK).toBe(1);
    TestBed.resetTestingModule();
    options.engineMaxRpm = undefined as unknown as number;
    await create(portFull);
    expect(views()[0].rpmMaxK).toBe(4);
  });

  it('sorts engine ids in natural order', async () => {
    await create([update('self.propulsion.10.revolutions', 30), update('self.propulsion.2.revolutions', 30)]);
    expect(views().map(v => v.id)).toEqual(['2', '10']);
  });

  it('updates names and dial ranges when Signal K metadata arrives after the values', async () => {
    await create(portFull);
    expect(views()[0].name).toBe('Port');
    setMeta('self.propulsion.port.revolutions', { displayName: 'Main', displayScale: { lower: 0, upper: 50, type: 'linear' } });
    expect(views()[0].name).toBe('Main');
    expect(views()[0].rpmMaxK).toBe(3);
  });

  it('uses the Signal K display range for a dial, per engine, and defaults otherwise', async () => {
    meta['self.propulsion.port.oilPressure'] = { displayScale: { lower: 0, upper: 1000000, type: 'linear' } };
    meta['self.propulsion.port.revolutions'] = { displayScale: { lower: 0, upper: 100, type: 'linear' } };
    await create([...portFull, update('self.propulsion.starboard.revolutions', 35), update('self.propulsion.starboard.oilPressure', 390000)]);
    const [port, stbd] = views();
    const oil = (v: EngineView) => v.readings.find(r => r.kind === 'oil')!;
    expect([oil(port).scale?.min, oil(port).scale?.max]).toEqual([0, 10]);
    expect([oil(stbd).scale?.min, oil(stbd).scale?.max]).toEqual([0, 6]);
    expect(port.rpmMaxK).toBe(6);
    expect(stbd.rpmMaxK).toBe(4);
  });

  it('grows the default fuel dial with the highest rate seen and keeps it when the rate falls', async () => {
    await create(portFull);
    live.next(update('self.propulsion.port.fuel.rate', 30 / 3600000));
    live.next(update('self.propulsion.port.fuel.rate', 5 / 3600000));
    const fuel = views()[0].readings.find(r => r.kind === 'fuel')!;
    expect(fuel.valueText).toBe('5.0');
    expect(fuel.scale?.max).toBe(40);
  });

  it('ends a small dial exactly at its Signal K display range, with the shared tick rule', async () => {
    meta['self.propulsion.port.oilPressure'] = { displayScale: { lower: 0, upper: 700000, type: 'linear' } };
    await create(portFull);
    const scale = views()[0].readings.find(r => r.kind === 'oil')!.scale!;
    expect([scale.min, scale.max]).toEqual([0, 7]);
    expect(scale.majorTicks).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(scale.minorTicks).toEqual([0.5, 1.5, 2.5, 3.5, 4.5, 5.5, 6.5]);
  });

  it('keeps the static dial parts between updates while their inputs do not change', async () => {
    meta['self.propulsion.port.revolutions'] = { zones: [{ lower: 3000 / 60, upper: 3500 / 60, state: 'alarm' }] };
    await create(portFull);
    const before = views()[0];
    live.next(update('self.propulsion.port.revolutions', 2200 / 60));
    live.next(update('self.propulsion.port.oilPressure', 390000));
    const after = views()[0];
    expect(after.rpmText).toBe((2200).toLocaleString());
    expect(after.rpmDial).toBe(before.rpmDial);
    const oil = (v: EngineView) => v.readings.find(r => r.kind === 'oil')!;
    expect(oil(after).valueText).toBe('3.9');
    expect(oil(after).scale).toBe(oil(before).scale);
    // New metadata rebuilds them.
    setMeta('self.propulsion.port.revolutions', { zones: [{ lower: 2500 / 60, upper: 4000 / 60, state: 'warn' }] });
    expect(views()[0].rpmDial).not.toBe(before.rpmDial);
  });

  it('keeps a reading with no reading now (null) in place as "--", with no dial value', async () => {
    await create(portFull);
    live.next(update('self.propulsion.port.oilPressure', null));
    live.next(update('self.propulsion.port.revolutions', null));
    const [v] = views();
    const oil = v.readings.find(r => r.kind === 'oil')!;
    expect([oil.valueText, oil.value]).toEqual(['--', null]);
    expect(v.readings.map(r => r.kind)).toEqual(['oil', 'temp', 'volts', 'fuel']);
    expect([v.rpmText, v.rpmK]).toEqual(['--', null]);
  });

  it('builds only what the layout shows', async () => {
    options.engineLayout = 'columns';
    meta['self.propulsion.port.revolutions'] = { zones: [{ lower: 3000 / 60, upper: 4000 / 60, state: 'alarm' }] };
    await create(portFull);
    const [v] = views();
    expect(v.rpmDial.majorTicks).toEqual([]);
    expect(v.rpmBands.length).toBe(1);
    expect(v.readings.every(r => r.scale === null)).toBe(true);
    expect(v.hoursText).toBe('');
  });

  it('keeps the alarm list when a notification update changes no engine alarm', async () => {
    const alarms = [alarm('notifications.propulsion.port.checkEngine', 'warn')];
    await create(portFull, alarms);
    const before = views();
    notifications.next([...alarms, alarm('notifications.navigation.anchor', 'alarm')]);
    expect(views()).toBe(before);
    notifications.next([alarm('notifications.propulsion.port.checkEngine', 'alarm')]);
    expect(views()[0].lamps[0].color).toBe(theme.zoneAlarm);
  });

  it('parses propulsion paths and ignores unrelated ones', () => {
    expect(WidgetEngineComponent.parsePath('self.propulsion.port.fuel.rate')).toEqual({ id: 'port', key: 'fuel.rate' });
    expect(WidgetEngineComponent.parsePath('self.electrical.batteries.1.voltage')).toBeNull();
    expect(WidgetEngineComponent.parsePath('self.propulsion.port')).toBeNull();
  });

  it('keeps a stale reading at its last good value, marked stale, and the revs too', async () => {
    options.engineLayout = 'columns';
    await create(portFull);
    live.next(FakeWidgetData.staleUpdate('self.propulsion.port.oilPressure', 350000));
    live.next(FakeWidgetData.staleUpdate('self.propulsion.port.revolutions', 1800 / 60));
    fixture.detectChanges();
    const [v] = views();
    const oil = v.readings.find(r => r.kind === 'oil')!;
    expect(oil.valueText).toBe('3.5');
    expect(oil.staleness?.stale).toBe(true);
    expect(v.readings.find(r => r.kind === 'volts')!.staleness).toBeNull();
    expect(v.rpmText).toBe((1800).toLocaleString());
    expect(v.rpmStaleness?.stale).toBe(true);
    const rows = fixture.nativeElement.querySelectorAll('.reading-row');
    expect(rows[0].classList.contains('kip-stale-mask')).toBe(true);
    expect(rows[1].classList.contains('kip-stale-mask')).toBe(false);

    live.next(update('self.propulsion.port.oilPressure', 360000));
    fixture.detectChanges();
    expect(views()[0].readings.find(r => r.kind === 'oil')!.staleness).toBeNull();
    expect(fixture.nativeElement.querySelector('.reading-row').classList.contains('kip-stale-mask')).toBe(false);
  });

  it.each([
    ['classic', '.classic-col'], ['dial', '.dial-col'], ['columns', '.col'], ['compact', '.compact-row']
  ])('%s layout: when all of an engine\'s readings are stale, its container carries the only mask', async (layout, container) => {
    options.engineLayout = layout;
    await create([...portFull, update('self.propulsion.starboard.revolutions', 30)]);
    for (const key of ['revolutions', 'oilPressure', 'temperature', 'alternatorVoltage', 'fuel.rate', 'runTime']) {
      live.next(FakeWidgetData.staleUpdate(`self.propulsion.port.${key}`, 1));
    }
    fixture.detectChanges();
    const [port, starboard] = fixture.nativeElement.querySelectorAll(container) as NodeListOf<HTMLElement>;
    expect(port.classList.contains('kip-stale-mask')).toBe(true);
    expect(port.querySelector('.kip-stale-mask')).toBeNull();
    expect(starboard.classList.contains('kip-stale-mask')).toBe(false);
  });

  it.each([
    ['classic', '.classic-single'], ['dial', '.dial-col'], ['columns', '.col'], ['compact', '.compact-row']
  ])('%s layout: an active alarm lamp keeps the mask off its engine; the stale readings take their own', async (layout, container) => {
    options.engineLayout = layout;
    await create(portFull, [alarm('notifications.propulsion.port.checkEngine', 'warn')]);
    for (const key of ['revolutions', 'oilPressure', 'temperature', 'alternatorVoltage', 'fuel.rate', 'runTime']) {
      live.next(FakeWidgetData.staleUpdate(`self.propulsion.port.${key}`, 1));
    }
    fixture.detectChanges();
    const port = fixture.nativeElement.querySelector(container) as HTMLElement;
    expect(port.querySelector('.lamp')).not.toBeNull();
    expect(port.querySelector('.lamp')?.closest('.kip-stale-mask')).toBeNull();
    expect(port.querySelector('.kip-stale-mask')).not.toBeNull();
  });

  it('lights the lamp of a stale reading in alarm, since the mask hides its colour', async () => {
    options.engineLayout = 'columns';
    await create(portFull, [alarm('notifications.propulsion.port.lowOilPressure', 'alarm')]);
    expect(views()[0].lamps).toEqual([]);
    live.next(FakeWidgetData.staleUpdate('self.propulsion.port.oilPressure', 350000));
    fixture.detectChanges();
    expect(views()[0].lamps.map(l => l.kind)).toEqual(['oil']);
    live.next(update('self.propulsion.port.oilPressure', 360000));
    fixture.detectChanges();
    expect(views()[0].lamps).toEqual([]);
  });

  it('masks the revs bar with the revs', async () => {
    options.engineLayout = 'columns';
    await create(portFull);
    live.next(FakeWidgetData.staleUpdate('self.propulsion.port.revolutions', 30));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.rpm-bar').classList.contains('kip-stale-mask')).toBe(true);
  });
});
