import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { Subject, filter } from 'rxjs';
import { WidgetInverterComponent } from './widget-inverter.component';
import { IPathUpdateWithPath, FRESH_STALENESS } from '../../core/services/data.service';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { WidgetStreamsDirective } from '../../core/directives/widget-streams.directive';
import { FakeWidgetStreams } from '../../../test-helpers/fake-widget-streams';
import { UnitsService } from '../../core/services/units.service';
import { States, TState } from '../../core/interfaces/signalk-interfaces';
import type { ITheme } from '../../core/services/app-service';
import type { InverterView } from './widget-inverter.types';

describe('WidgetInverterComponent', () => {
  let fixture: ComponentFixture<WidgetInverterComponent>;
  let component: WidgetInverterComponent;
  /** Live updates of every tree; each observed key receives the ones under its root. */
  let live: Subject<IPathUpdateWithPath>;
  /** Live updates of the AC PV power path set in the options. */
  let manualPv: Subject<IPathUpdateWithPath>;
  let streams: FakeWidgetStreams;

  const options = {
    color: 'blue',
    ignoreZones: false,
    inverterLayout: 'flow' as string,
    inverterRatedPowerW: null as number | null,
    inverterShowAcPv: false,
    inverterPvRatedPowerW: null as number | null,
    paths: { acPvPower: { path: '' } } as Record<string, { path: string }>,
    inverter: { trackedDevices: [] as { id: string; source: string; key: string }[], optionsById: {} }
  };
  /** The options the widget reads; set a new object to change them after creation. */
  const runtimeOptions = signal(options);
  const meta: Record<string, unknown> = {};
  /** Signal K metadata arriving after the values: the path's update arrives again with it. */
  const setMeta = (path: string, value: unknown) => {
    meta[path] = value;
    streams.metaChanged(path);
  };
  const units = {
    convertToUnit: (unit: string, v: number) => unit === 'celsius' ? v - 273.15 : v,
    getDefaults: () => ({ Temperature: 'celsius' }),
    getSymbol: (unit: string) => unit === 'celsius' ? '°C' : unit
  };
  const theme = {
    contrast: '#fff', contrastDim: '#aaa', contrastDimmer: '#555',
    blue: '#4c9bff', blueDim: '#6fa2e4', blueDimmer: '#253e5f', green: '#3cc46b',
    zoneNominal: '#4c9bff', zoneAlert: '#f2c230', zoneWarn: '#ff8a3d', zoneAlarm: '#f0524d', zoneEmergency: '#ff2d2d'
  } as unknown as ITheme;

  const update = (path: string, value: unknown, state: TState = States.Normal): IPathUpdateWithPath => ({
    path,
    update: { data: { value, timestamp: new Date('2026-01-01T00:00:00Z') }, state, staleness: FRESH_STALENESS, meta: null }
  });
  const MULTI = 'self.electrical.inverters.multi';
  const boat = [
    update(`${MULTI}.name`, 'MultiPlus'),
    update(`${MULTI}.inverterMode`, 'inverting'),
    update(`${MULTI}.dc.voltage`, 12.8),
    update(`${MULTI}.dc.current`, -58),
    update(`${MULTI}.acout.voltage`, 230),
    update(`${MULTI}.acout.current`, 3.1),
    update(`${MULTI}.acout.frequency`, 50),
    update(`${MULTI}.acout.power`, 710),
    update(`${MULTI}.temperature`, 311.15),
  ];

  let pvInitial: IPathUpdateWithPath[] = [];
  let chargerInitial: IPathUpdateWithPath[] = [];
  /** One stream source per wildcard key, as the directive would deliver it: the root's known paths, then its live updates. */
  const tree = (root: string, initial: IPathUpdateWithPath[]) => ({
    initial: initial.filter(u => u.path.startsWith(root)),
    live$: live.pipe(filter(u => u.path.startsWith(root)))
  });
  const create = async (initial: IPathUpdateWithPath[]) => {
    live = new Subject<IPathUpdateWithPath>();
    manualPv = new Subject<IPathUpdateWithPath>();
    runtimeOptions.set(options);
    streams = new FakeWidgetStreams({
      devices: tree('self.electrical.inverters.', initial),
      chargers: tree('self.electrical.chargers.', chargerInitial),
      pvInverter: tree('self.electrical.pvinverter.', pvInitial),
      pvInverters: tree('self.electrical.pvinverters.', pvInitial),
      acPvPower: { live$: manualPv.asObservable() }
    }, path => meta[path] ?? null);
    await TestBed.configureTestingModule({
      imports: [WidgetInverterComponent],
      providers: [
        { provide: WidgetRuntimeDirective, useValue: { options: () => runtimeOptions() } },
        { provide: WidgetStreamsDirective, useValue: streams },
        { provide: UnitsService, useValue: units },
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(WidgetInverterComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('id', 'w-inv');
    fixture.componentRef.setInput('type', 'widget-inverter');
    fixture.componentRef.setInput('theme', theme);
    fixture.detectChanges();
  };
  const views = () => (component as unknown as { views: () => InverterView[] }).views();
  const view = (id = 'multi') => views().find(v => v.id === id)!;
  const n = (v: number, d: number) => v.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });

  beforeEach(() => {
    TestBed.resetTestingModule();
    options.ignoreZones = false;
    options.inverter.trackedDevices = [];
    options.inverterRatedPowerW = null;
    options.inverterPvRatedPowerW = null;
    options.inverterShowAcPv = false;
    options.paths = { acPvPower: { path: '' } };
    pvInitial = [];
    chargerInitial = [];
    for (const k of Object.keys(meta)) delete meta[k];
  });

  it('discovers inverters and uses the published name', async () => {
    await create(boat);
    expect(WidgetInverterComponent.DEFAULT_CONFIG.paths).toMatchObject({
      devices: { path: 'self.electrical.inverters.*', isPathConfigurable: false },
      chargers: { path: 'self.electrical.chargers.*', isPathConfigurable: false },
      pvInverter: { path: 'self.electrical.pvinverter.*', isPathConfigurable: false },
      pvInverters: { path: 'self.electrical.pvinverters.*', isPathConfigurable: false }
    });
    expect(streams.observed).toEqual(expect.arrayContaining(['devices', 'chargers', 'pvInverter', 'pvInverters']));
    expect(views().map(v => [v.id, v.name])).toEqual([['multi', 'MultiPlus']]);
  });

  it('shows battery in, AC power out, and the mode', async () => {
    await create(boat);
    const v = view();
    expect([v.powerText, v.powerUnit]).toEqual(['710', 'W']);
    expect(v.dcMain).toBe(`${n(12.8, 1)} V`);
    expect(v.dcParts.join(' · ')).toBe(`${n(-58, 1)} A · ${n(742, 0)} W`);
    expect([v.acMain, v.acSub]).toEqual(['230 V', `${n(50, 1)} Hz`]);
    expect(v.stateText).toBe('Inverting');
    expect(v.temperatureText).toBe('38 °C');
  });

  it('fills the output current against the rating set in Signal K, with its zones', async () => {
    meta[`${MULTI}.acout.current`] = {
      displayScale: { lower: 0, upper: 13 },
      zones: [{ lower: 11, upper: 13, state: 'warn' }]
    };
    await create(boat);
    const v = view();
    expect(v.loadText).toBe(`${n(3.1, 1)} / 13 A`);
    expect(v.fraction).toBeCloseTo(3.1 / 13);
    expect(v.bands).toHaveLength(1);
  });

  it('without a rating, scales to the highest current seen', async () => {
    await create(boat);
    expect(view().loadText).toBe(`${n(3.1, 1)} A`);
    expect(view().fraction).toBeCloseTo(3.1 / 5);
  });

  it('colours a reading in a zone with the zone colour, keeping the mode', async () => {
    await create([...boat, update(`${MULTI}.temperature`, 345, States.Warn)]);
    let v = view();
    expect(v.stateText).toBe('Inverting');
    expect(v.temperatureColor).toBe(theme.zoneWarn);
    expect(v.valueColor).toBe(theme.blue);
    TestBed.resetTestingModule();
    await create([...boat, update(`${MULTI}.acout.current`, 12, States.Alarm)]);
    v = view();
    expect(v.valueColor).toBe(theme.zoneAlarm);
    expect(v.barColor).toBe(theme.zoneAlarm);
  });

  it('colours a charging mode green and a fault in the alarm colour', async () => {
    await create([...boat.filter(u => !u.path.endsWith('inverterMode')), update(`${MULTI}.inverterMode`, 'charging')]);
    expect(view().stateColor).toBe(theme.green);
    TestBed.resetTestingModule();
    await create([...boat.filter(u => !u.path.endsWith('inverterMode')), update(`${MULTI}.inverterMode`, 'fault')]);
    expect(view().stateColor).toBe(theme.zoneAlarm);
  });

  it('marks an inverter that is off', async () => {
    await create([...boat.filter(u => !u.path.endsWith('inverterMode')), update(`${MULTI}.inverterMode`, 'off')]);
    const v = view();
    expect(v.off).toBe(true);
    expect(v.powerText).toBe('0');
    expect(v.fraction).toBe(0);
  });

  it('fills the output bar against the rating set in the widget', async () => {
    options.inverterRatedPowerW = 3000;
    await create(boat);
    expect(view().loadText).toBe(`710 / ${n(3000, 0)} W`);
    expect(view().fraction).toBeCloseTo(710 / 3000);
  });

  it('takes the output rating from a display range on acout.power in Signal K', async () => {
    meta[`${MULTI}.acout.power`] = { displayScale: { lower: 0, upper: 3000 } };
    await create(boat);
    expect(view().loadText).toBe(`710 / ${n(3000, 0)} W`);
  });

  it('prefers each inverter\'s own range in Signal K over the rating set in the widget', async () => {
    meta[`${MULTI}.acout.power`] = { displayScale: { lower: 0, upper: 3000 } };
    options.inverterRatedPowerW = 5000;
    await create([...boat, update('self.electrical.inverters.0.acout.voltage', 230), update('self.electrical.inverters.0.acout.power', 500)]);
    expect(view().loadText).toBe(`710 / ${n(3000, 0)} W`);
    // The widget rating stays the fallback for an inverter without a range of its own.
    expect(view('0').loadText).toBe(`500 / ${n(5000, 0)} W`);
  });

  it('shows -- for the load without a power reading, and 0 while off', async () => {
    options.inverterRatedPowerW = 3000;
    await create(boat.filter(u => !u.path.endsWith('acout.power') && !u.path.endsWith('acout.current')));
    expect(view().loadText).toBe(`-- / ${n(3000, 0)} W`);
    TestBed.resetTestingModule();
    await create([...boat.filter(u => !u.path.endsWith('inverterMode')), update(`${MULTI}.inverterMode`, 'off')]);
    expect(view().loadText).toBe(`0 / ${n(3000, 0)} W`);
    expect(view().fraction).toBe(0);
  });

  it('shows AC PV once, on the first inverter, and only uses it for that inverter\'s feed-in', async () => {
    options.inverterShowAcPv = true;
    pvInitial = [update('self.electrical.pvinverter.100.l1.power', 320)];
    const second = 'self.electrical.inverters.zz';
    await create([...boat.filter(u => !u.path.endsWith('acout.power')), update(`${MULTI}.acout.power`, -50),
      update(`${second}.acout.voltage`, 230), update(`${second}.acout.power`, -50)]);
    expect(views().map(v => v.id)).toEqual(['multi', 'zz']);
    expect(view().pv!.text).toBe('320 W');
    expect(view().feedingIn).toBe(true);
    expect(view('zz').pv).toBeNull();
    expect(view('zz').feedingIn).toBe(false);
  });

  it('takes the AC PV rating from a display range on the PV power path in Signal K', async () => {
    options.inverterShowAcPv = true;
    meta['self.electrical.pvinverter.100.l1.power'] = { displayScale: { lower: 0, upper: 600 } };
    pvInitial = [update('self.electrical.pvinverter.100.l1.power', 320)];
    await create(boat);
    expect(view().pv).toEqual(expect.objectContaining({ text: '320 / 600 W' }));
    expect(view().pv!.fraction).toBeCloseTo(320 / 600);
  });

  it('takes the AC PV rating from the range on the path set in the options', async () => {
    options.inverterShowAcPv = true;
    options.paths = { acPvPower: { path: 'self.electrical.ac.pv.phase.A.realPower' } };
    meta['self.electrical.ac.pv.phase.A.realPower'] = { displayScale: { lower: 0, upper: 800 } };
    await create(boat);
    expect(streams.observed).toContain('acPvPower');
    manualPv.next(update('self.electrical.ac.pv.phase.A.realPower', 400));
    expect(view().pv!.text).toBe('400 / 800 W');
  });

  it('updates the name, the rating and the zones when the Signal K metadata arrives after the values', async () => {
    await create(boat);
    expect([view().name, view().loadText, view().bands.length]).toEqual(['MultiPlus', `${n(3.1, 1)} A`, 0]);

    setMeta(`${MULTI}.acout.current`, {
      displayName: 'Main inverter', displayScale: { lower: 0, upper: 13 }, zones: [{ lower: 11, upper: 13, state: 'warn' }]
    });
    expect([view().name, view().loadText, view().bands.length]).toEqual(['Main inverter', `${n(3.1, 1)} / 13 A`, 1]);

    setMeta(`${MULTI}.acout.power`, { displayScale: { lower: 0, upper: 3000 } });
    expect(view().loadText).toBe(`710 / ${n(3000, 0)} W`);
  });

  it.each([
    { from: 'found', path: 'self.electrical.pvinverter.100.power', option: '' },
    { from: 'set in the options', path: 'self.electrical.ac.pv.phase.A.realPower', option: 'self.electrical.ac.pv.phase.A.realPower' }
  ])('updates the AC PV rating when its metadata arrives after the values, on the path $from', async ({ path, option }) => {
    options.inverterShowAcPv = true;
    options.paths = { acPvPower: { path: option } };
    pvInitial = [update('self.electrical.pvinverter.100.power', 400)];
    await create(boat);
    manualPv.next(update('self.electrical.ac.pv.phase.A.realPower', 400));
    expect(view().pv!.text).toBe('400 W');

    setMeta(path, { displayScale: { lower: 0, upper: 800 } });

    expect(view().pv!.text).toBe('400 / 800 W');
  });

  it('keeps the sign on readings but never fills a bar below zero', async () => {
    options.inverterRatedPowerW = 4000;
    await create([...boat.filter(u => !u.path.endsWith('acout.power')), update(`${MULTI}.acout.power`, -350),
      update(`${MULTI}.acin.voltage`, 230), update(`${MULTI}.acin.current`, -1.5), update(`${MULTI}.acin.currentLimit`, 16)]);
    const v = view();
    expect(v.powerText).toBe(n(-350, 0));
    expect(v.loadText).toBe(`0 / ${n(4000, 0)} W`);
    expect(v.fraction).toBe(0);
    expect(v.feedingIn).toBe(true);
    expect(v.shore!.text).toBe(`${n(-1.5, 1)} / 16 A`);
    expect(v.shore!.fraction).toBe(0);
  });

  it('shows AC PV as a bar against its rating, and feeds in only while it produces', async () => {
    options.inverterShowAcPv = true;
    options.inverterPvRatedPowerW = 600;
    pvInitial = [update('self.electrical.pvinverter.100.l1.power', 320)];
    await create([...boat.filter(u => !u.path.endsWith('acout.power')), update(`${MULTI}.acout.power`, -150)]);
    const v = view();
    expect(v.pv).toEqual(expect.objectContaining({ producing: true, text: `320 / 600 W` }));
    expect(v.pv!.fraction).toBeCloseTo(320 / 600);
    expect(v.feedingIn).toBe(true);
  });

  it('ignores a small reverse reading while the AC PV is idle', async () => {
    options.inverterShowAcPv = true;
    options.inverterPvRatedPowerW = 600;
    pvInitial = [update('self.electrical.pvinverter.100.l1.power', 0)];
    await create([...boat.filter(u => !u.path.endsWith('acout.power')), update(`${MULTI}.acout.power`, -50)]);
    expect(view().pv).toEqual(expect.objectContaining({ producing: false, text: '0 / 600 W', fraction: 0 }));
    expect(view().feedingIn).toBe(false);
  });

  it('still shows clearly negative output as feeding in when the PV meter reads 0', async () => {
    options.inverterShowAcPv = true;
    pvInitial = [update('self.electrical.pvinverter.100.l1.power', 0)];
    await create([...boat.filter(u => !u.path.endsWith('acout.power')), update(`${MULTI}.acout.power`, -150)]);
    expect(view().feedingIn).toBe(true);
  });

  it('keeps AC PV hidden unless switched on, even when Signal K has a PV inverter', async () => {
    pvInitial = [update('self.electrical.pvinverter.100.l1.power', 320)];
    await create(boat);
    expect(view().pv).toBeNull();
    expect(streams.used.get('self.electrical.pvinverter.100.l1.power')).toBe(false);
  });

  it('hides AC PV when switched off, and shows the latest PV reading when switched on again', async () => {
    options.inverterShowAcPv = true;
    pvInitial = [update('self.electrical.pvinverter.100.l1.power', 320)];
    await create(boat);
    expect(view().pv!.text).toBe('320 W');

    runtimeOptions.set({ ...options, inverterShowAcPv: false });
    fixture.detectChanges();
    expect(view().pv).toBeNull();
    // Readings that arrive while it is off are not shown, but kept.
    live.next(update('self.electrical.pvinverter.100.l1.power', 350));
    expect(view().pv).toBeNull();
    expect(streams.used.get('self.electrical.pvinverter.100.l1.power')).toBe(false);

    runtimeOptions.set({ ...options, inverterShowAcPv: true });
    fixture.detectChanges();
    expect(view().pv!.text).toBe('350 W');
  });

  it('finds PV under the plural name and adds up three-phase lines', async () => {
    options.inverterShowAcPv = true;
    pvInitial = [update('self.electrical.pvinverters.1.l1.power', 100), update('self.electrical.pvinverters.1.l2.power', 110),
      update('self.electrical.pvinverters.1.l3.power', 90)];
    await create(boat);
    expect(view().pv!.text).toBe('300 W');
  });

  it('uses the AC PV path set in the options instead of finding one', async () => {
    options.inverterShowAcPv = true;
    options.paths = { acPvPower: { path: 'self.electrical.ac.pv.phase.A.realPower' } };
    pvInitial = [update('self.electrical.pvinverter.100.l1.power', 999)];
    await create(boat);
    manualPv.next(update('self.electrical.ac.pv.phase.A.realPower', 410));
    expect(view().pv!.text).toBe('410 W');
  });

  it('without PV data, needs clearly negative output to count as feeding in', async () => {
    await create([...boat.filter(u => !u.path.endsWith('acout.power')), update(`${MULTI}.acout.power`, -60)]);
    expect(view().pv).toBeNull();
    expect(view().feedingIn).toBe(false);
  });

  it('does not treat a few watts either side of zero as feeding in', async () => {
    await create([...boat.filter(u => !u.path.endsWith('acout.power')), update(`${MULTI}.acout.power`, -8)]);
    expect(view().feedingIn).toBe(false);
  });

  it('shows the shore input as a bar against its current limit', async () => {
    await create([...boat, update(`${MULTI}.acin.voltage`, 229), update(`${MULTI}.acin.current`, 6.2), update(`${MULTI}.acin.currentLimit`, 16)]);
    expect(view().shore).toEqual(expect.objectContaining({ connected: true, text: `${n(6.2, 1)} / 16 A` }));
    expect(view().shore!.fraction).toBeCloseTo(6.2 / 16);
  });

  it('greys out the shore bar when shore power is not connected', async () => {
    await create([...boat, update(`${MULTI}.acin.voltage`, 0), update(`${MULTI}.acState.acIn1Available`, 0)]);
    expect(view().shore).toEqual(expect.objectContaining({ connected: false, text: 'Not connected', fraction: 0 }));
  });

  it('shows the shore input as not connected while the inverter ignores it', async () => {
    await create([...boat, update(`${MULTI}.acin.voltage`, 229), update(`${MULTI}.acin.current`, 0), update(`${MULTI}.acState.ignoreAcIn1.state`, 1)]);
    expect(view().shore).toEqual(expect.objectContaining({ connected: false, text: 'Not connected', fraction: 0 }));
  });

  it('has no shore bar on an inverter without an input', async () => {
    await create(boat);
    expect(view().shore).toBeNull();
  });

  it('reads the battery from the charger half of an inverter/charger, and shows charging', async () => {
    const charger = 'self.electrical.chargers.276';
    chargerInitial = [update(`${charger}.voltage`, 13.25), update(`${charger}.current`, 8.1),
      update(`${charger}.power`, 116), update(`${charger}.capacity.stateOfCharge`, 0.52)];
    await create([update('self.electrical.inverters.276.inverterMode', 'bulk'), update('self.electrical.inverters.276.acout.voltage', 243),
      update('self.electrical.inverters.276.acout.power', -120)]);
    const v = view('276');
    expect(v.dcMain).toBe(`${n(13.25, 1)} V`);
    expect(v.dcParts.join(' · ')).toBe(`52% · ${n(8.1, 1)} A · ${n(107, 0)} W`);
    expect(v.dcParts).toEqual(['52%', `${n(8.1, 1)} A`, `${n(107, 0)} W`]);
    expect(v.charging).toBe(true);
    // Negative output power (AC-coupled PV pushing back) keeps its sign; the AC arrow reverses.
    expect(v.powerText).toBe(n(-120, 0));
    expect(v.feedingIn).toBe(true);
    expect(v.fraction).toBe(0);
    expect(views().map(x => x.id)).toEqual(['276']);
    expect(streams.used.get(`${charger}.voltage`)).toBe(true);
  });

  it('keeps charger readings that arrive before their inverter, and applies them when it appears', async () => {
    chargerInitial = [update('self.electrical.chargers.276.voltage', 13.25), update('self.electrical.chargers.276.current', 8.1)];
    await create([]);
    expect(views()).toEqual([]);
    live.next(update('self.electrical.inverters.276.acout.voltage', 243));
    const v = view('276');
    expect(v.dcMain).toBe(`${n(13.25, 1)} V`);
    expect(v.dcParts).toContain(`${n(8.1, 1)} A`);
  });

  it('reads plain ac.* as the output on devices without acout', async () => {
    await create([update('self.electrical.inverters.0.dc.voltage', 24.6), update('self.electrical.inverters.0.ac.voltage', 120),
      update('self.electrical.inverters.0.ac.current', 8)]);
    const v = view('0');
    expect(v.acMain).toBe('120 V');
    expect([v.powerText, v.powerUnit]).toEqual([n(960, 0), 'W']);
  });

  it('prefers acout.* over ac.* whatever order they arrive in', async () => {
    const id = 'self.electrical.inverters.0';
    await create([update(`${id}.acout.voltage`, 230), update(`${id}.ac.voltage`, 120), update(`${id}.ac.current`, 8)]);
    expect(view('0').acMain).toBe('230 V');
    live.next(update(`${id}.ac.voltage`, 118));
    live.next(update(`${id}.acout.current`, 2));
    expect(view('0').acMain).toBe('230 V');
    expect([view('0').powerText, view('0').powerUnit]).toEqual(['460', 'W']);
  });

  it('prefers acin.1.currentLimit over acin.currentLimit', async () => {
    await create([...boat, update(`${MULTI}.acin.voltage`, 229), update(`${MULTI}.acin.current`, 6.2),
      update(`${MULTI}.acin.1.currentLimit`, 30), update(`${MULTI}.acin.currentLimit`, 16)]);
    expect(view().shore!.text).toBe(`${n(6.2, 1)} / 30 A`);
  });

  it('prefers inverterMode over mode', async () => {
    await create([...boat, update(`${MULTI}.mode`, 'charging')]);
    expect(view().stateText).toBe('Inverting');
  });

  it('ignores chargers that are not inverters', async () => {
    await create(boat);
    const before = views();
    live.next(update('self.electrical.chargers.solo.voltage', 13.1));
    expect(views()).toBe(before);
    expect(streams.used.get('self.electrical.chargers.solo.voltage')).toBe(false);
  });

  it('shows only the tracked inverters', async () => {
    options.inverter.trackedDevices = [{ id: '0', source: 'default', key: '0||default' }];
    await create([...boat, update('self.electrical.inverters.0.dc.voltage', 24.6), update('self.electrical.inverters.0.serialNumber', 'HQ1')]);
    expect(views().map(v => v.id)).toEqual(['0']);
    // Paths of an inverter outside the selection, and keys the widget does not read, are not used.
    expect(streams.used.get('self.electrical.inverters.0.dc.voltage')).toBe(true);
    expect(streams.used.get(`${MULTI}.dc.voltage`)).toBe(false);
    expect(streams.used.get('self.electrical.inverters.0.serialNumber')).toBe(false);
  });

  it('parses inverter paths', () => {
    expect(WidgetInverterComponent.parsePath('self.electrical.inverters.multi.acout.current')).toEqual({ id: 'multi', key: 'acout.current' });
    expect(WidgetInverterComponent.parsePath('self.electrical.inverters.multi')).toBeNull();
  });
});
