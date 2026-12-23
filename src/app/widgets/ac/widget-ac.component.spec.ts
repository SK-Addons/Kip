import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { Subject } from 'rxjs';
import { WidgetAcComponent } from './widget-ac.component';
import { DEFAULT_CONFIG } from './widget-ac.config';
import { IPathUpdateWithPath, FRESH_STALENESS } from '../../core/data/data.service';
import { WidgetDataDirective } from '../../core/widget/widget-data.directive';
import { FakeWidgetData } from '../../../test-helpers/fake-widget-data';
import { WidgetRuntimeDirective } from '../../core/widget/widget-runtime.directive';
import { UnitsService } from '../../core/data/units.service';
import { States, TState } from '../../core/interfaces/signalk-interfaces';
import type { ITheme } from '../../core/theme/theme.service';
import type { AcView } from './widget-ac.types';

describe('WidgetAcComponent', () => {
  let fixture: ComponentFixture<WidgetAcComponent>;
  let component: WidgetAcComponent;
  let live: Subject<IPathUpdateWithPath>;
  let streams: FakeWidgetData;

  const options = {
    color: 'blue',
    ignoreZones: false,
    acLayout: 'rows' as string,
    ac: { trackedDevices: [] as { id: string }[], optionsById: {} }
  };
  const meta: Record<string, unknown> = {};
  /** Signal K metadata arriving after the values: the path's update arrives again with it. */
  const setMeta = (path: string, value: unknown) => {
    meta[path] = value;
    streams.metaChanged(path);
  };
  const units = { convertToUnit: (_unit: string, v: number) => v };
  const theme = {
    contrast: '#fff', contrastDim: '#aaa', contrastDimmer: '#555',
    blue: '#4c9bff', blueDim: '#6fa2e4', blueDimmer: '#253e5f',
    orange: '#ff8a3d', orangeDim: '#da986f', orangeDimmer: '#573929',
    zoneNominal: '#4c9bff', zoneAlert: '#f2c230', zoneWarn: '#ff8a3d', zoneAlarm: '#f0524d', zoneEmergency: '#ff2d2d'
  } as unknown as ITheme;

  const update = (path: string, value: unknown, state: TState = States.Normal): IPathUpdateWithPath => ({
    path,
    update: { data: { value, timestamp: new Date('2026-01-01T00:00:00Z') }, state, staleness: FRESH_STALENESS, meta: null }
  });
  const SHORE = 'self.electrical.ac.shore';
  const GEN = 'self.electrical.ac.generator';
  const boat = [
    update(`${SHORE}.phase.A.lineNeutralVoltage`, 229),
    update(`${SHORE}.phase.A.current`, 14.1, States.Warn),
    update(`${SHORE}.phase.A.frequency`, 50),
    update(`${SHORE}.phase.A.realPower`, 3240),
    update(`${GEN}.phase.A.lineNeutralVoltage`, 231),
    update(`${GEN}.phase.A.current`, 8.2),
    update(`${GEN}.phase.B.lineNeutralVoltage`, 229),
    update(`${GEN}.phase.B.current`, 7.6),
    update(`${GEN}.phase.C.lineNeutralVoltage`, 230),
    update(`${GEN}.phase.C.current`, 9.0),
    update(`${GEN}.phase.A.frequency`, 50.1),
    update(`${GEN}.total.realPower`, 5620),
  ];

  const create = async (initial: IPathUpdateWithPath[]) => {
    live = new Subject<IPathUpdateWithPath>();
    streams = new FakeWidgetData({ devices: { initial, live$: live.asObservable() } }, path => meta[path] ?? null);
    await TestBed.configureTestingModule({
      imports: [WidgetAcComponent],
      providers: [
        { provide: WidgetDataDirective, useValue: streams },
        { provide: WidgetRuntimeDirective, useValue: { options: () => options } },
        { provide: UnitsService, useValue: units },
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(WidgetAcComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('id', 'w-ac');
    fixture.componentRef.setInput('type', 'widget-ac');
    fixture.componentRef.setInput('theme', theme);
    fixture.detectChanges();
  };
  const views = () => (component as unknown as { views: () => AcView[] }).views();
  const view = (id: string) => views().find(v => v.id === id)!;

  beforeEach(() => {
    TestBed.resetTestingModule();
    options.ignoreZones = false;
    options.acLayout = 'rows';
    options.ac.trackedDevices = [];
    for (const k of Object.keys(meta)) delete meta[k];
  });

  it('discovers AC sources and names them from their id', async () => {
    await create(boat);
    expect(DEFAULT_CONFIG.paths).toMatchObject({ devices: { path: 'self.electrical.ac.*', isPathConfigurable: false } });
    expect(streams.observed).toContain('devices');
    expect(views().map(v => [v.id, v.name])).toEqual([['generator', 'Generator'], ['shore', 'Shore']]);
  });

  it('shows power, and current against the limit set in Signal K', async () => {
    meta[`${SHORE}.phase.A.current`] = { displayScale: { lower: 0, upper: 16 } };
    await create(boat);
    const shore = view('shore');
    expect([shore.powerText, shore.powerUnit]).toEqual([(3.24).toLocaleString(undefined, { minimumFractionDigits: 2 }), 'kW']);
    expect(shore.currentText).toBe((14.1).toLocaleString(undefined, { minimumFractionDigits: 1 }));
    expect(shore.limitText).toBe('16 A');
    expect(shore.fraction).toBeCloseTo(14.1 / 16);
    expect(shore.multiPhase).toBe(false);
  });

  it('bands the current bar with its zones and colours the readings in the zone colour', async () => {
    meta[`${SHORE}.phase.A.current`] = {
      displayScale: { lower: 0, upper: 16 },
      zones: [{ lower: 13, upper: 15, state: 'warn' }, { lower: 15, upper: 16, state: 'alarm' }]
    };
    await create(boat);
    const shore = view('shore');
    expect(shore.stateText).toBe('');
    expect(shore.inZone).toBe(true);
    expect(shore.valueColor).toBe(theme.zoneWarn);
    expect(shore.barColor).toBe(theme.zoneWarn);
    expect(shore.bands.map(b => [Math.round(b.left * 10) / 10, Math.round(b.width * 10) / 10])).toEqual([[81.3, 12.5], [93.8, 6.3]]);
  });

  it('shows L1-L3 for a three-phase source, with total power', async () => {
    await create(boat);
    const gen = view('generator');
    expect(gen.multiPhase).toBe(true);
    expect(gen.lines.map(l => l.label)).toEqual(['L1', 'L2', 'L3']);
    expect(gen.lines.map(l => l.voltageText)).toEqual(['231', '229', '230']);
    expect([gen.powerText, gen.powerUnit]).toEqual([(5.62).toLocaleString(undefined, { minimumFractionDigits: 2 }), 'kW']);
    expect(gen.frequencyText).toBe((50.1).toLocaleString(undefined, { minimumFractionDigits: 1 }));
  });

  it('without a range, scales the bar to the highest current seen, rounded up to 5 A', async () => {
    await create(boat);
    const shore = view('shore');
    expect(shore.limitText).toBe('');
    // 14.1 A * 1.1 = 15.5, rounded up to 20 A
    expect(shore.fraction).toBeCloseTo(14.1 / 20);
  });

  it('marks a source with no supply as off', async () => {
    await create([update(`${SHORE}.phase.A.lineNeutralVoltage`, 0), update(`${SHORE}.phase.A.current`, 0)]);
    const shore = view('shore');
    expect(shore.off).toBe(true);
    expect(shore.stateText).toBe('Off');
    expect(shore.fraction).toBe(0);
  });

  it('shows the device mode when nothing is in a zone', async () => {
    await create([...boat, update('self.electrical.ac.inverter.voltage', 229), update('self.electrical.ac.inverter.current', 3.1),
      update('self.electrical.ac.inverter.mode', 'inverting')]);
    const inverter = view('inverter');
    expect(inverter.stateText).toBe('Inverting');
    expect(inverter.inZone).toBe(false);
  });

  it('prefers the Signal K display name, then the published name', async () => {
    meta[`${SHORE}.phase.A.current`] = { displayName: 'Pontoon 12' };
    await create([...boat, update(`${GEN}.name`, 'Onan 9 kW')]);
    expect(view('shore').name).toBe('Pontoon 12');
    expect(view('generator').name).toBe('Onan 9 kW');
  });

  it('updates the name, the limit and the zones when the Signal K metadata arrives after the values', async () => {
    await create(boat);
    expect([view('shore').name, view('shore').limitText, view('shore').bands.length]).toEqual(['Shore', '', 0]);

    setMeta(`${SHORE}.phase.A.current`, {
      displayName: 'Pontoon 12', displayScale: { lower: 0, upper: 16 }, zones: [{ lower: 13, upper: 16, state: 'warn' }]
    });
    expect([view('shore').name, view('shore').limitText, view('shore').bands.length]).toEqual(['Pontoon 12', '16 A', 1]);

    setMeta(`${SHORE}.phase.A.current`, { displayScale: { lower: 0, upper: 32 } });
    expect([view('shore').name, view('shore').limitText, view('shore').bands.length]).toEqual(['Shore', '32 A', 0]);
  });

  it('ignores zones when asked', async () => {
    options.ignoreZones = true;
    await create(boat);
    expect(view('shore').inZone).toBe(false);
    expect(view('shore').valueColor).toBe(theme.blue);
    expect(view('shore').barColor).toBe(theme.blue);
  });

  it('shows only the tracked sources', async () => {
    options.ac.trackedDevices = [{ id: 'shore' }];
    await create(boat);
    expect(views().map(v => v.id)).toEqual(['shore']);
  });

  it('reports a path unused when its source is outside the selection or its reading is not read', async () => {
    options.ac.trackedDevices = [{ id: 'shore' }];
    await create([...boat, update(`${SHORE}.phase.A.apparentPower`, 3300), update(`${SHORE}.phase.X.current`, 1)]);
    expect(streams.used.get(`${SHORE}.phase.A.current`)).toBe(true);
    expect(streams.used.get(`${GEN}.phase.A.current`)).toBe(false);
    expect(streams.used.get(`${SHORE}.phase.A.apparentPower`)).toBe(false);
    expect(streams.used.get(`${SHORE}.phase.X.current`)).toBe(false);
  });

  it('reports every source path it reads as used when no source is selected', async () => {
    await create(boat);
    expect(streams.used.get(`${GEN}.total.realPower`)).toBe(true);
    expect(streams.used.get(`${SHORE}.phase.A.frequency`)).toBe(true);
  });

  it('shows a source that publishes only power and frequency, or only a total power', async () => {
    await create([update('self.electrical.ac.pv.phase.A.realPower', 640), update('self.electrical.ac.pv.phase.A.frequency', 50),
      update('self.electrical.ac.grid.total.realPower', 1200)]);
    expect(views().map(v => v.id)).toEqual(['grid', 'pv']);
    expect([view('pv').powerText, view('pv').powerUnit]).toEqual(['640', 'W']);
    expect(view('pv').currentText).toBe('--');
    expect([view('grid').powerText, view('grid').powerUnit]).toEqual([(1.2).toLocaleString(undefined, { minimumFractionDigits: 2 }), 'kW']);
  });

  it('shows no total power while a line or the published total has no reading', async () => {
    const id = 'self.electrical.ac.inv';
    await create([update(`${id}.phase.A.realPower`, 500), update(`${id}.phase.B.realPower`, 400)]);
    expect(view('inv').powerText).toBe('900');
    live.next(update(`${id}.phase.B.realPower`, null));
    expect(view('inv').powerText).toBe('--');

    // A line that never sends power is left out of the sum.
    live.next(update(`${id}.phase.C.lineNeutralVoltage`, 230));
    live.next(update(`${id}.phase.B.realPower`, 400));
    expect(view('inv').powerText).toBe('900');
    live.next(update(`${id}.total.realPower`, 950));
    expect(view('inv').powerText).toBe('950');
    live.next(update(`${id}.total.realPower`, null));
    expect(view('inv').powerText).toBe('--');
  });

  it('maps phases numbered 0/1/2 to L1-L3, whatever order they arrive in', async () => {
    const id = 'self.electrical.ac.gen';
    await create([update(`${id}.phase.1.lineNeutralVoltage`, 229), update(`${id}.phase.2.lineNeutralVoltage`, 230),
      update(`${id}.phase.0.lineNeutralVoltage`, 231)]);
    expect(view('gen').lines.map(l => [l.label, l.voltageText])).toEqual([['L1', '231'], ['L2', '229'], ['L3', '230']]);
  });

  it('keeps phases numbered 1/2/3 on L1-L3, and 2/3 alone on L2/L3', async () => {
    const id = 'self.electrical.ac.gen';
    await create([update(`${id}.phase.3.lineNeutralVoltage`, 230), update(`${id}.phase.2.lineNeutralVoltage`, 229)]);
    expect(view('gen').lines.map(l => [l.label, l.voltageText])).toEqual([['L2', '229'], ['L3', '230']]);
  });

  it('prefers lineNeutralVoltage over voltage and realPower over power, whatever order they arrive in', async () => {
    const id = 'self.electrical.ac.shore';
    await create([update(`${id}.phase.A.lineNeutralVoltage`, 230), update(`${id}.phase.A.voltage`, 400),
      update(`${id}.phase.A.realPower`, 500), update(`${id}.phase.A.power`, 900)]);
    expect(view('shore').voltageText).toBe('230');
    live.next(update(`${id}.phase.A.voltage`, 401));
    live.next(update(`${id}.phase.A.power`, 901));
    expect(view('shore').voltageText).toBe('230');
    expect(view('shore').powerText).toBe('500');
  });

  it('takes the name from a fixed line, not the busiest one', async () => {
    meta[`${GEN}.phase.A.current`] = { displayName: 'Genset' };
    meta[`${GEN}.phase.C.current`] = { displayName: 'Other' };
    await create(boat);
    expect(view('generator').name).toBe('Genset');
  });

  it('counts a mode in an alarm zone in the source colour', async () => {
    await create([...boat, update(`${SHORE}.mode`, 'fault', States.Alarm)]);
    expect(view('shore').valueColor).toBe(theme.zoneAlarm);
  });

  it('maps phase names and parses paths', () => {
    expect(['A', 'b', 'L3', '1'].map(WidgetAcComponent.lineOf)).toEqual(['line1', 'line2', 'line3', 'line1']);
    expect(WidgetAcComponent.parsePath('self.electrical.ac.shore.phase.A.current')).toEqual({ id: 'shore', key: 'phase.A.current' });
    expect(WidgetAcComponent.parsePath('self.electrical.ac.shore')).toBeNull();
  });
});
