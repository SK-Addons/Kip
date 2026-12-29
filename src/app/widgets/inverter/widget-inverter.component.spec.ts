import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { Subject, filter } from 'rxjs';
import { WidgetInverterComponent } from './widget-inverter.component';
import { PATHS } from './widget-inverter.config';
import type { IPathUpdateWithPath } from '../../core/data/data.service';
import { WidgetRuntimeDirective } from '../../widget-kit/runtime/widget-runtime.directive';
import { WidgetDataDirective } from '../../widget-kit/runtime/widget-data.directive';
import { FakeWidgetData } from '../../../test-helpers/fake-widget-data';
import { UnitsService } from '../../core/data/units.service';
import { States } from '../../core/interfaces/signalk-interfaces';
import { formatNumber } from '../../widget-kit/text/number-format.util';

describe('WidgetInverterComponent', () => {
  let fixture: ComponentFixture<WidgetInverterComponent>;
  /** Live updates of every tree; each observed key receives the ones under its root. */
  let live: Subject<IPathUpdateWithPath>;
  let streams: FakeWidgetData;

  const options = {
    color: 'blue',
    ignoreZones: false,
    inverterLayout: 'flow' as string,
    inverterRatedPowerW: null as number | null,
    inverterShowAcPv: false,
    inverterPvRatedPowerW: null as number | null,
    paths: { acPvPower: { path: '' } } as Record<string, { path: string }>,
    inverter: { trackedDevices: [] as { id: string }[], optionsById: {} }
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
    convertToUnit: (unit: string, v: number) => unit === 'celsius' ? v - 273.15 : unit === 'percent' ? v * 100 : v,
    getDefaults: () => ({ Temperature: 'celsius' }),
    getSymbol: (unit: string) => ({ celsius: '°C', percent: '%' } as Record<string, string>)[unit] ?? unit ?? ''
  };
  const { pathUpdate: update, staleUpdate } = FakeWidgetData;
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
    runtimeOptions.set(options);
    streams = new FakeWidgetData({
      devices: tree('self.electrical.inverters.', initial),
      chargers: tree('self.electrical.chargers.', chargerInitial),
      pvInverter: tree('self.electrical.pvinverter.', pvInitial),
      pvInverters: tree('self.electrical.pvinverters.', pvInitial)
    }, path => meta[path] ?? null);
    await TestBed.configureTestingModule({
      imports: [WidgetInverterComponent],
      providers: [
        { provide: WidgetRuntimeDirective, useValue: { options: () => runtimeOptions() } },
        { provide: WidgetDataDirective, useValue: streams },
        { provide: UnitsService, useValue: units },
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(WidgetInverterComponent);
    fixture.componentRef.setInput('id', 'w-inv');
    fixture.componentRef.setInput('type', 'widget-inverter');
    fixture.componentRef.setInput('theme', {});
    fixture.detectChanges();
  };
  const host = () => fixture.nativeElement as HTMLElement;
  /** Without the spaces around, nor the non-breaking ones. */
  const text = (element: Element | null | undefined) => element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const push = (...updates: IPathUpdateWithPath[]) => {
    updates.forEach(item => live.next(item));
    fixture.detectChanges();
  };
  const masked = (element: Element = host()) => [...element.querySelectorAll('.kip-stale-mask')]
    .map(part => part.className.split(' ').find(name => !name.startsWith('kip-')) ?? part.localName);
  /** The inverters as shown. */
  const rows = () => [...host().querySelectorAll('.erow')].map(row => {
    const [batteryArrow, outputArrow] = row.querySelectorAll('.flow-arrow');
    const [battery, , output] = row.querySelectorAll('.node');
    return {
      name: text(row.querySelector('.name')),
      state: text(row.querySelector('.chip')),
      stateColor: row.querySelector<HTMLElement>('.chip')?.style.getPropertyValue('--chip-color'),
      power: text(row.querySelector('.big')),
      powerColor: row.querySelector<HTMLElement>('.big')!.style.color,
      battery: text(battery?.querySelector('.side-strong')),
      batteryDetails: text(battery?.querySelector('widget-details')),
      output: [...output?.querySelectorAll('widget-value') ?? []].map(text),
      details: text(row.querySelector('.details')),
      charging: batteryArrow?.classList.contains('reverse'),
      feedingIn: outputArrow?.classList.contains('reverse'),
      off: row.classList.contains('off'),
      bars: Object.fromEntries([...row.querySelectorAll('.bar-label')].map(label => {
        const bar = label.nextElementSibling!;
        const fill = bar.querySelector<HTMLElement>('i')!;
        return [text(label), {
          text: text(bar.nextElementSibling), pct: Number.parseFloat(fill.style.width), color: fill.style.background,
          idle: bar.classList.contains('idle'), bands: bar.querySelectorAll('b').length
        }];
      }))
    };
  });
  const first = () => rows()[0];
  const n = formatNumber;
  /** The boat, with one of the paths of the inverter at another value. */
  const boatWith = (key: string, value: unknown) => [...boat.filter(item => item.path !== `${MULTI}.${key}`), update(`${MULTI}.${key}`, value)];
  const PV = 'self.electrical.pvinverter.100';

  beforeEach(() => {
    TestBed.resetTestingModule();
    options.ignoreZones = false;
    options.inverterLayout = 'flow';
    options.inverter.trackedDevices = [];
    options.inverterRatedPowerW = null;
    options.inverterPvRatedPowerW = null;
    options.inverterShowAcPv = false;
    options.paths = { acPvPower: { path: '' } };
    pvInitial = [];
    chargerInitial = [];
    for (const k of Object.keys(meta)) delete meta[k];
  });

  it('shows an inverter: battery, power out, AC out, mode and temperature', async () => {
    await create(boat);
    expect(PATHS).toMatchObject({
      devices: { path: 'self.electrical.inverters.*' }, chargers: { path: 'self.electrical.chargers.*' },
      pvInverter: { path: 'self.electrical.pvinverter.*' }, pvInverters: { path: 'self.electrical.pvinverters.*' }
    });
    expect([...streams.observed].sort()).toEqual(expect.arrayContaining(['chargers', 'devices', 'pvInverter', 'pvInverters']));
    expect(rows()).toEqual([expect.objectContaining({
      name: 'MultiPlus', state: 'Inverting', power: '710W', battery: `${n(12.8, 1)}V`, batteryDetails: `${n(-58, 1)}A · 742W`,
      output: ['230V', `${n(50, 1)}Hz`], details: '38°C', charging: false, feedingIn: false, off: false
    })]);
  });

  it('shows the same in rows', async () => {
    options.inverterLayout = 'rows';
    await create(boat);
    expect(text(host().querySelector('.side'))).toBe(`${n(12.8, 1)}V${n(-58, 1)}A · 742W`);
    expect(first()).toMatchObject({ power: '710W', details: `230V · ${n(50, 1)}Hz · 38°C` });
  });

  describe('AC output paths', () => {
    const id = 'self.electrical.inverters.0';

    it('takes the names of the Signal K specification', async () => {
      await create([update(`${id}.ac.lineNeutralVoltage`, 120), update(`${id}.ac.current`, 8), update(`${id}.ac.realPower`, 940)]);
      expect(first()).toMatchObject({ name: '0', output: ['120V'], power: '940W' });
    });

    it('takes the short names, and works out the power', async () => {
      await create([update(`${id}.ac.voltage`, 120), update(`${id}.ac.current`, 8)]);
      expect(first()).toMatchObject({ output: ['120V'], power: '960W' });
    });

    it('takes acout first, whatever order they come in, and a live one before a stale one', async () => {
      await create([update(`${id}.acout.voltage`, 230), update(`${id}.ac.lineNeutralVoltage`, 120)]);
      push(update(`${id}.ac.lineNeutralVoltage`, 118));
      expect(first().output).toEqual(['230V']);
      push(staleUpdate(`${id}.acout.voltage`, 230));
      expect(first().output).toEqual(['118V']);
    });
  });

  describe('several output lines', () => {
    /** Lines of 1000 W, 2000 W…, by the names of Victron or of NMEA 2000. */
    const victron = ['acout', 'acout2', 'acout3'].flatMap((line, i) => [
      update(`${MULTI}.${line}.voltage`, 228 + i), update(`${MULTI}.${line}.current`, 4 * (i + 1)), update(`${MULTI}.${line}.power`, 1000 * (i + 1))
    ]);
    const n2k = ['ac', 'ac.phase.B'].flatMap((line, i) => [
      update(`${MULTI}.${line}.lineNeutralVoltage`, 119 + 2 * i), update(`${MULTI}.${line}.current`, 4 * (i + 1)), update(`${MULTI}.${line}.realPower`, 1000 * (i + 1))
    ]);

    it('adds up their power, averages their voltage and shows the current of the busiest (Victron)', async () => {
      await create(victron);
      expect(first()).toMatchObject({ power: `${n(6, 2)}kW`, output: ['229V'], bars: { Output: { text: `${n(12, 1)} A` } } });
    });

    it('does the same for NMEA 2000', async () => {
      await create(n2k);
      expect(first()).toMatchObject({ power: `${n(3, 2)}kW`, output: ['120V'], bars: { Output: { text: `${n(8, 1)} A` } } });
    });

    it('takes a first line named as a phase', async () => {
      await create([update(`${MULTI}.ac.phase.A.realPower`, 600), update(`${MULTI}.ac.phase.B.realPower`, 300)]);
      expect(first().power).toBe('900W');
    });

    it('works out the power of a line that does not send it, and has no total while a line has no value', async () => {
      await create(n2k.filter(({ path }) => !path.endsWith('realPower')));
      expect(first().power).toBe(`${n((119 * 4 + 121 * 8) / 1000, 2)}kW`);
      push(update(`${MULTI}.ac.phase.B.current`, null));
      expect(first().power).toBe('--W');
    });

    it('shows the total against the rating of the options, or the sum of the ranges once every line has one', async () => {
      options.inverterRatedPowerW = 12000;
      await create(n2k);
      expect(first().bars['Output']).toMatchObject({ text: `${n(3000, 0)} / ${n(12000, 0)} W`, pct: 25 });
      setMeta(`${MULTI}.ac.realPower`, { displayScale: { lower: 0, upper: 3000 } });
      fixture.detectChanges();
      expect(first().bars['Output'].pct).toBe(25);
      setMeta(`${MULTI}.ac.phase.B.realPower`, { displayScale: { lower: 0, upper: 3000 } });
      fixture.detectChanges();
      expect(first().bars['Output']).toMatchObject({ text: `${n(3000, 0)} / ${n(6000, 0)} W`, pct: 50 });
    });

    it('takes the busiest line against its own limit', async () => {
      meta[`${MULTI}.ac.current`] = { displayScale: { lower: 0, upper: 5 } };
      meta[`${MULTI}.ac.phase.B.current`] = { displayScale: { lower: 0, upper: 50 } };
      await create(n2k);
      expect(first().bars['Output']).toMatchObject({ text: `${n(4, 1)} / ${n(5, 1)} A`, pct: 80 });
    });

    it('is off only when every line is, and colours the power with the most severe zone of the lines', async () => {
      await create(n2k);
      push(update(`${MULTI}.ac.lineNeutralVoltage`, 0));
      expect(first().off).toBe(false);
      push(update(`${MULTI}.ac.phase.B.current`, 8, States.Alarm));
      expect(first().powerColor).toBe('var(--kip-zone-alarm-color)');
      push(update(`${MULTI}.ac.phase.B.lineNeutralVoltage`, 0));
      expect(first()).toMatchObject({ off: true, power: '0W' });
    });

    it('masks what sums up the lines when one is stale', async () => {
      await create([...n2k, update(`${MULTI}.dc.voltage`, 12.8)]);
      push(...n2k.filter(({ path }) => path.includes('phase.B')).map(({ path, update: { data } }) => staleUpdate(path, data.value)));
      expect(first()).toMatchObject({ power: `${n(3, 2)}kW`, off: false });
      // The AC out node has only the voltage: it is masked as a whole.
      expect(masked()).toEqual(['big', 'node', 'level-bar', 'load-text']);
    });
  });

  it('takes mode when inverterMode is empty', async () => {
    await create([update(`${MULTI}.inverterMode`, ' '), update(`${MULTI}.mode`, 'off'), update(`${MULTI}.dc.voltage`, 12.8)]);
    expect(first()).toMatchObject({ state: 'Off', off: true });
  });

  it('takes inverterMode before mode', async () => {
    await create([...boat, update(`${MULTI}.mode`, 'charging')]);
    expect(first().state).toBe('Inverting');
  });

  it.each([['charging', 'var(--kip-green-color)'], ['fault', 'var(--kip-zone-alarm-color)'], ['passthrough', 'var(--kip-contrast-dim-color)']])(
    'colours the mode %s', async (mode, color) => {
      await create(boatWith('inverterMode', mode));
      expect(first().stateColor).toBe(color);
    });

  it.each([['inverterMode', 'off', 'Off'], ['acout.voltage', 0, 'Inverting']])('shows an inverter as off from its %s', async (key, value, state) => {
    options.inverterRatedPowerW = 3000;
    await create(boatWith(key, value));
    expect(first()).toMatchObject({ off: true, power: '0W', state, bars: { Output: { text: `0 / ${n(3000, 0)} W`, pct: 0 } } });
  });

  it('colours the power with the most severe zone of the output, and each other reading with its own', async () => {
    await create([...boatWith('acout.current', 3.1), update(`${MULTI}.temperature`, 345, States.Warn)]);
    expect(first().powerColor).toBe('');
    expect(host().querySelector<HTMLElement>('.details widget-value')!.style.color).toBe('var(--kip-zone-warn-color)');
    push(update(`${MULTI}.acout.current`, 12, States.Alarm));
    expect(first()).toMatchObject({ powerColor: 'var(--kip-zone-alarm-color)', bars: { Output: { color: 'var(--kip-zone-alarm-color)' } } });
  });

  it('ignores zones when asked', async () => {
    options.ignoreZones = true;
    await create([...boat, update(`${MULTI}.acout.current`, 12, States.Alarm)]);
    expect(first()).toMatchObject({ powerColor: '', bars: { Output: { color: 'var(--value-color)' } } });
  });

  describe('output bar', () => {
    it('shows the current against the highest seen, then against the range of Signal K with its zones', async () => {
      await create(boat);
      expect(first().bars['Output']).toMatchObject({ text: `${n(3.1, 1)} A`, pct: 62, bands: 0 });
      setMeta(`${MULTI}.acout.current`, { displayName: 'Main', displayScale: { lower: 0, upper: 31 }, zones: [{ lower: 25, state: 'warn' }] });
      fixture.detectChanges();
      expect(first()).toMatchObject({ name: 'Main', bars: { Output: { text: `${n(3.1, 1)} / 31 A`, bands: 1 } } });
      expect(first().bars['Output'].pct).toBeCloseTo(10);
    });

    it('shows the power against its rating: the range of Signal K, else the one of the options', async () => {
      options.inverterRatedPowerW = 7100;
      await create([...boat, update('self.electrical.inverters.0.acout.power', 500)]);
      expect(rows().map(shown => shown.bars['Output'].text)).toEqual([`500 / ${n(7100, 0)} W`, `710 / ${n(7100, 0)} W`]);
      setMeta(`${MULTI}.acout.power`, { displayScale: { lower: 0, upper: 3550 } });
      fixture.detectChanges();
      expect(rows().map(shown => shown.bars['Output'].text)).toEqual([`500 / ${n(7100, 0)} W`, `710 / ${n(3550, 0)} W`]);
      expect(rows()[1].bars['Output'].pct).toBeCloseTo(20);
    });

    it('shows "--" against the rating without a power', async () => {
      options.inverterRatedPowerW = 3000;
      await create([update(`${MULTI}.acout.voltage`, 230)]);
      expect(first()).toMatchObject({ power: '--W', bars: { Output: { text: `-- / ${n(3000, 0)} W`, pct: 0 } } });
    });
  });

  describe('shore', () => {
    const shore = (...more: [string, unknown][]) => [...boat, ...more.map(([key, value]) => update(`${MULTI}.${key}`, value))];

    it('is not there for an inverter without an input', async () => {
      await create(boat);
      expect(Object.keys(first().bars)).toEqual(['Output']);
    });

    it('shows its current against its limit, acin.1 first', async () => {
      await create(shore(['acin.voltage', 229], ['acin.current', 4], ['acin.currentLimit', 16]));
      expect(first().bars['Shore']).toMatchObject({ text: `${n(4, 1)} / 16 A`, pct: 25, idle: false });
      push(update(`${MULTI}.acin.1.currentLimit`, 40));
      expect(first().bars['Shore']).toMatchObject({ text: `${n(4, 1)} / 40 A`, pct: 10 });
    });

    it.each<[string, [string, unknown][]]>([
      ['its voltage is low', [['acin.voltage', 0]]],
      ['it is not available', [['acin.voltage', 229], ['acState.acIn1Available', 0]]],
      ['the inverter ignores it', [['acin.voltage', 229], ['acin.current', 0], ['acState.ignoreAcIn1.state', 1]]]
    ])('is not connected when %s', async (_, more) => {
      await create(shore(...more));
      expect(first().bars['Shore']).toMatchObject({ text: 'Not connected', pct: 0, idle: true });
    });
  });

  describe('several shore lines', () => {
    const lines = [4, 15, 9].flatMap((amps, i) => {
      const line = `${MULTI}.acin${i ? i + 1 : ''}`;
      return [update(`${line}.voltage`, 230), update(`${line}.current`, amps)];
    });

    it('shows the busiest line against the limit, else the highest seen of the lines', async () => {
      await create([...boat, ...lines]);
      expect(first().bars['Shore']).toMatchObject({ text: `${n(15, 1)} A`, pct: 75 });
      push(update(`${MULTI}.acin.1.currentLimit`, 16));
      expect(first().bars['Shore']).toMatchObject({ text: `${n(15, 1)} / 16 A`, pct: 93.75 });
    });

    it('is not connected only when every line has a low voltage', async () => {
      await create([...boat, ...lines]);
      push(update(`${MULTI}.acin.voltage`, 0), update(`${MULTI}.acin2.voltage`, 0));
      expect(first().bars['Shore'].idle).toBe(false);
      push(update(`${MULTI}.acin3.voltage`, 0));
      expect(first().bars['Shore']).toMatchObject({ text: 'Not connected', pct: 0, idle: true });
    });

    it('is masked when the current of one line is stale', async () => {
      await create([...boat, ...lines]);
      push(staleUpdate(`${MULTI}.acin.current`, 4));
      expect(first().bars['Shore'].text).toBe(`${n(15, 1)} A`);
      expect(masked()).toEqual(['level-bar', 'load-text']);
    });
  });

  describe('AC PV', () => {
    beforeEach(() => {
      options.inverterShowAcPv = true;
      pvInitial = [update(`${PV}.l1.power`, 320)];
    });

    it('is hidden, and does not count for the staleness, until switched on; then shows the latest value', async () => {
      options.inverterShowAcPv = false;
      await create(boat);
      push(update(`${PV}.l1.power`, 350));
      expect(first().bars['AC PV']).toBeUndefined();
      expect(streams.used.get(`${PV}.l1.power`)).toBe(false);
      runtimeOptions.set({ ...options, inverterShowAcPv: true });
      fixture.detectChanges();
      expect(first().bars['AC PV'].text).toBe('350 W');
      push(update(`${PV}.l1.power`, 360));
      expect(streams.used.get(`${PV}.l1.power`)).toBe(true);
    });

    it('takes its rating from Signal K, even after the values, else from the options', async () => {
      options.inverterPvRatedPowerW = 640;
      await create(boat);
      expect(first().bars['AC PV']).toMatchObject({ text: '320 / 640 W', pct: 50, idle: false });
      setMeta(`${PV}.l1.power`, { displayScale: { lower: 0, upper: 800 } });
      fixture.detectChanges();
      expect(first().bars['AC PV']).toMatchObject({ text: '320 / 800 W', pct: 40 });
    });

    it('adds up the lines of an inverter, and the inverters', async () => {
      pvInitial = [
        ...[100, 110, 90].map((watts, i) => update(`self.electrical.pvinverters.1.l${i + 1}.power`, watts)),
        update(`${PV}.power`, 200), update(`${PV}.l1.power`, 150)
      ];
      await create(boat);
      expect(first().bars['AC PV'].text).toBe('500 W');
    });

    it('takes the colour of its zone, the most severe of its lines', async () => {
      await create(boat);
      expect(first().bars['AC PV'].color).toBe('var(--value-color)');
      push(update(`${PV}.l1.power`, 900, States.Warn));
      expect(first().bars['AC PV'].color).toBe('var(--kip-zone-warn-color)');
      push(update(`${PV}.l2.power`, 950, States.Alarm));
      expect(first().bars['AC PV'].color).toBe('var(--kip-zone-alarm-color)');
    });

    it('keeps the rating of a line without a value now', async () => {
      [1, 2].forEach(line => { meta[`${PV}.l${line}.power`] = { displayScale: { lower: 0, upper: 400 } }; });
      pvInitial = [update(`${PV}.l1.power`, 200), update(`${PV}.l2.power`, null)];
      await create(boat);
      expect(first().bars['AC PV']).toMatchObject({ text: '200 / 800 W', pct: 25 });
    });

    it('takes the path of the options in place of the PV inverters', async () => {
      options.paths = { acPvPower: { path: 'self.electrical.ac.pv.phase.A.realPower' } };
      await create(boat);
      expect(first().bars['AC PV']).toBeUndefined();
      streams.setReading('acPvPower', { value: 400, unit: 'W', range: { min: 0, max: 800 } });
      fixture.detectChanges();
      expect(first().bars['AC PV']).toMatchObject({ text: '400 / 800 W', pct: 50 });
    });

    it('is on the first inverter only, and only confirms the feed-in of that one', async () => {
      await create([...boatWith('acout.power', -50), update('self.electrical.inverters.zz.acout.power', -50)]);
      expect(rows().map(shown => [shown.name, 'AC PV' in shown.bars, shown.feedingIn])).toEqual([['MultiPlus', true, true], ['Zz', false, false]]);
    });

    it('is greyed out while it does not produce, but never hides a clear feed-in', async () => {
      pvInitial = [update(`${PV}.l1.power`, 0)];
      await create(boatWith('acout.power', -50));
      expect(first()).toMatchObject({ feedingIn: false, bars: { 'AC PV': { text: '0 W', idle: true } } });
      push(update(`${MULTI}.acout.power`, -150));
      expect(first().feedingIn).toBe(true);
    });
  });

  it.each([[-8, false], [-60, false], [-150, true]])('takes %d W without PV data as feeding in: %s', async (watts, feedingIn) => {
    options.inverterRatedPowerW = 4000;
    await create(boatWith('acout.power', watts));
    // The power keeps its sign; the load is never below zero.
    expect(first()).toMatchObject({ feedingIn, power: `${n(watts, 0)}W`, bars: { Output: { text: `0 / ${n(4000, 0)} W`, pct: 0 } } });
  });

  it('masks what a stale power says of the feed-in, and says nothing of it while off', async () => {
    // Without a current, which would give a live power.
    await create([update(`${MULTI}.dc.voltage`, 12.8), update(`${MULTI}.acout.power`, -150)]);
    push(staleUpdate(`${MULTI}.acout.power`, -150));
    const feedIn = () => [...host().querySelectorAll('span')].find(span => text(span) === 'Feeding in');
    expect(feedIn()?.classList.contains('kip-stale-mask')).toBe(true);

    push(update(`${MULTI}.inverterMode`, 'off'));
    expect(first()).toMatchObject({ off: true, power: '0W', feedingIn: false });
    expect(feedIn()).toBeUndefined();
  });

  it('masks a feed-in that only a stale current says', async () => {
    await create([update(`${MULTI}.dc.voltage`, 12.8), update(`${MULTI}.acout.current`, -5)]);
    expect(first().feedingIn).toBe(true);
    push(staleUpdate(`${MULTI}.acout.current`, -5));
    const feedIn = [...host().querySelectorAll('span')].find(span => text(span) === 'Feeding in');
    expect(feedIn?.classList.contains('kip-stale-mask')).toBe(true);
  });

  describe('charger half', () => {
    const CHARGER = 'self.electrical.chargers.276';
    const charger = [
      update(`${CHARGER}.voltage`, 13.25), update(`${CHARGER}.current`, 8.1), update(`${CHARGER}.power`, 116), update(`${CHARGER}.capacity.stateOfCharge`, 0.52)
    ];

    it('gives the battery side of an inverter/charger, even when it comes first', async () => {
      chargerInitial = charger;
      await create([]);
      expect(rows()).toEqual([]);
      expect(streams.used.get(`${CHARGER}.voltage`)).toBe(false);
      push(update('self.electrical.inverters.276.acout.voltage', 243));
      expect(rows()).toEqual([expect.objectContaining({
        battery: `${n(13.25, 1)}V`, batteryDetails: `52% · ${n(8.1, 1)}A · 107W`, charging: true
      })]);
      push(...charger);
      expect(streams.used.get(`${CHARGER}.voltage`)).toBe(true);
    });

    it('shows no charger that is not an inverter', async () => {
      chargerInitial = charger;
      await create(boat);
      expect(rows().length).toBe(1);
      expect(streams.used.get(`${CHARGER}.voltage`)).toBe(false);
    });
  });

  it('shows the selected inverters only, and counts for the staleness only what it shows', async () => {
    options.inverter.trackedDevices = [{ id: '0' }];
    await create([...boat, update('self.electrical.inverters.0.dc.voltage', 24.6), update('self.electrical.inverters.0.serialNumber', 'HQ1')]);
    expect(rows().map(shown => shown.battery)).toEqual([`${n(24.6, 1)}V`]);
    expect([...streams.used].filter(([, used]) => used).map(([path]) => path)).toEqual(['self.electrical.inverters.0.dc.voltage']);
  });

  describe('stale data', () => {
    it('does not let a stale "off" hide a live output, nor a stale input state a live current', async () => {
      await create([...boatWith('inverterMode', 'off'), update(`${MULTI}.acin.current`, 4), update(`${MULTI}.acState.acIn1Available`, 0)]);
      expect(first()).toMatchObject({ off: true, power: '0W', bars: { Shore: { text: 'Not connected' } } });
      push(staleUpdate(`${MULTI}.inverterMode`, 'off'), staleUpdate(`${MULTI}.acState.acIn1Available`, 0));
      expect(first()).toMatchObject({ off: false, power: '710W', bars: { Shore: { text: `${n(4, 1)} A` } } });
    });

    it('masks the zero of an inverter that only a stale mode says is off', async () => {
      await create([update(`${MULTI}.inverterMode`, 'off'), update(`${MULTI}.dc.voltage`, 12.8), update(`${MULTI}.acout.power`, null)]);
      push(staleUpdate(`${MULTI}.inverterMode`, 'off'));
      expect(first()).toMatchObject({ off: true, power: '0W' });
      expect(masked()).toEqual(['chip', 'big']);
    });

    it('masks what is stale, and what is worked out from it', async () => {
      await create(boat);
      push(staleUpdate(`${MULTI}.dc.current`, -50));
      expect(first().batteryDetails).toBe(`${n(-50, 1)}A · 640W`);
      expect([...host().querySelectorAll('.kip-stale-mask')].map(text)).toEqual([`${n(-50, 1)}A`, '640W']);
      push(staleUpdate(`${MULTI}.dc.voltage`, 12.8), staleUpdate(`${MULTI}.acout.current`, 3), staleUpdate(`${MULTI}.inverterMode`, 'inverting'));
      expect(masked()).toEqual(['chip', 'node', 'level-bar', 'load-text']);
    });

    it.each(['flow', 'rows'])('shows one mask on an inverter whose readings are all stale (%s)', async layout => {
      options.inverterLayout = layout;
      await create([...boat, update('self.electrical.inverters.0.dc.voltage', 24.6)]);
      push(...boat.filter(item => !item.path.endsWith('.name')).map(({ path, update: { data } }) => staleUpdate(path, data.value)));
      expect(masked()).toEqual(['erow']);
    });
  });
});
