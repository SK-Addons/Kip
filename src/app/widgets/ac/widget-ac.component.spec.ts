import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { Subject } from 'rxjs';
import { WidgetAcComponent } from './widget-ac.component';
import { PATHS } from './widget-ac.config';
import type { IPathUpdateWithPath } from '../../core/data/data.service';
import { WidgetDataDirective } from '../../widget-kit/runtime/widget-data.directive';
import { FakeWidgetData } from '../../../test-helpers/fake-widget-data';
import { WidgetRuntimeDirective } from '../../widget-kit/runtime/widget-runtime.directive';
import { UnitsService } from '../../core/data/units.service';
import { States } from '../../core/interfaces/signalk-interfaces';
import { formatNumber } from '../../widget-kit/text/number-format.util';

describe('WidgetAcComponent', () => {
  let fixture: ComponentFixture<WidgetAcComponent>;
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
  const units = { convertToUnit: (_unit: string, v: number) => v, getSymbol: (unit: string | null) => unit ?? '', getDefaults: () => ({}) };
  const { pathUpdate: update, staleUpdate } = FakeWidgetData;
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
    fixture.componentRef.setInput('id', 'w-ac');
    fixture.componentRef.setInput('type', 'widget-ac');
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
  /** The rows as shown, by name. */
  const rows = () => [...host().querySelectorAll('.erow')].map(row => ({
    name: text(row.querySelector('.name')),
    state: text(row.querySelector('.chip')),
    power: text(row.querySelector('.big')),
    powerColor: row.querySelector<HTMLElement>('.big')!.style.color,
    side: text(row.querySelector('.side')),
    details: text(row.querySelector('widget-details')),
    fills: [...row.querySelectorAll<HTMLElement>('level-bar i')].map(fill => Number.parseFloat(fill.style.width)),
    barColor: row.querySelector<HTMLElement>('level-bar i')!.style.background,
    bands: [...row.querySelectorAll<HTMLElement>('level-bar b')].map(band => [Number.parseFloat(band.style.left), Number.parseFloat(band.style.width)]),
    phases: [...row.querySelectorAll('.phase-label')].map(label => {
      const [voltage, current] = [label.nextElementSibling?.nextElementSibling, label.nextElementSibling?.nextElementSibling?.nextElementSibling];
      return [text(label), text(voltage), text(current)];
    }),
    off: row.classList.contains('off'),
    masked: row.classList.contains('kip-stale-mask') ? ['erow'] : masked(row)
  }));
  const row = (name: string) => rows().find(shown => shown.name === name)!;
  const n = formatNumber;

  beforeEach(() => {
    TestBed.resetTestingModule();
    options.ignoreZones = false;
    options.acLayout = 'rows';
    options.ac.trackedDevices = [];
    for (const k of Object.keys(meta)) delete meta[k];
  });

  it('finds the sources, named from their id', async () => {
    await create(boat);
    expect(PATHS).toMatchObject({ devices: { path: 'self.electrical.ac.*' } });
    expect(streams.observed).toEqual(['devices']);
    expect(rows().map(shown => shown.name)).toEqual(['Generator', 'Shore']);
  });

  it('shows the power, and the current against the limit of Signal K', async () => {
    meta[`${SHORE}.phase.A.current`] = { displayScale: { lower: 0, upper: 16 } };
    await create(boat);
    expect(row('Shore')).toMatchObject({
      power: `${n(3.24, 2)}kW`, side: `${n(14.1, 1)} / 16 A`, details: `229V · ${n(50, 1)}Hz`, phases: [], fills: [88.125]
    });
  });

  it('scales the bar to the highest current seen without a limit, rounded up to 5 A, and keeps the scale', async () => {
    await create(boat);
    expect(row('Shore').side).toBe(`${n(14.1, 1)}A`);
    expect(row('Shore').fills).toEqual([70.5]);
    push(update(`${SHORE}.phase.A.current`, 2));
    expect(row('Shore').fills).toEqual([10]);
  });

  it('gives the lines without a limit one scale, so that the busiest is the one with the most current', async () => {
    const currents = [['A', 6], ['B', 12], ['C', 3]].map(([phase, amps]) => update(`${GEN}.phase.${phase}.current`, amps));
    await create(currents);
    expect(row('Generator').fills).toEqual([40, 80, 20]);
    TestBed.resetTestingModule();
    options.acLayout = 'compact';
    await create(currents);
    expect(host().querySelector<HTMLElement>('.strip-row level-bar i')!.style.width).toBe('80%');
  });

  it('draws the zones of the current on its bar, and colours the power with the most severe zone of the source', async () => {
    meta[`${SHORE}.phase.A.current`] = {
      displayScale: { lower: 0, upper: 16 }, zones: [{ lower: 12, upper: 14, state: 'warn' }, { lower: 14, state: 'alarm' }]
    };
    await create([...boat, update(`${SHORE}.mode`, 'fault', States.Alarm)]);
    expect(row('Shore')).toMatchObject({
      powerColor: 'var(--kip-zone-alarm-color)', barColor: 'var(--kip-zone-warn-color)', bands: [[75, 12.5], [87.5, 12.5]], state: 'Fault'
    });
  });

  it('ignores zones when asked', async () => {
    options.ignoreZones = true;
    await create(boat);
    expect(row('Shore')).toMatchObject({ powerColor: '', barColor: 'var(--value-color)' });
  });

  it('shows L1 to L3 for a three-phase source, with the total it sends', async () => {
    await create(boat);
    expect(row('Generator')).toMatchObject({
      power: `${n(5.62, 2)}kW`, side: `${n(50.1, 1)}Hz`,
      phases: [['L1', '231V', `${n(8.2, 1)}A`], ['L2', '229V', `${n(7.6, 1)}A`], ['L3', '230V', `${n(9, 1)}A`]]
    });
  });

  it('marks a source without supply as off', async () => {
    await create([update(`${SHORE}.phase.A.lineNeutralVoltage`, 0), update(`${SHORE}.phase.A.current`, 0)]);
    expect(row('Shore')).toMatchObject({ off: true, state: 'Off', power: '0W', fills: [0] });
  });

  it('leaves no old current on the lines of a source that is off', async () => {
    const lines = ['A', 'B'].flatMap(phase => [update(`${GEN}.phase.${phase}.lineNeutralVoltage`, 230), update(`${GEN}.phase.${phase}.current`, 10)]);
    await create(lines);
    push(...['A', 'B'].flatMap(phase => [
      update(`${GEN}.phase.${phase}.lineNeutralVoltage`, 0),
      FakeWidgetData.staleUpdate(`${GEN}.phase.${phase}.current`, 10)
    ]));
    expect(row('Generator')).toMatchObject({ off: true, fills: [0, 0], phases: [['L1', '0V', `${n(0, 1)}A`], ['L2', '0V', `${n(0, 1)}A`]] });
  });

  it('takes the display name of Signal K from the first line that has one, then the published name', async () => {
    await create([...boat, update(`${SHORE}.name`, 'Pontoon')]);
    expect(rows().map(shown => shown.name)).toEqual(['Generator', 'Pontoon']);
    setMeta(`${GEN}.phase.C.current`, { displayName: 'Other' });
    setMeta(`${GEN}.phase.A.current`, { displayName: 'Genset' });
    setMeta(`${SHORE}.phase.A.current`, { displayName: 'Pontoon 12', displayScale: { lower: 0, upper: 32 } });
    fixture.detectChanges();
    expect(rows().map(shown => shown.name)).toEqual(['Genset', 'Pontoon 12']);
    expect(row('Pontoon 12').side).toContain('/ 32 A');
  });

  it('shows the selected sources only, and counts for the staleness only what it shows', async () => {
    options.ac.trackedDevices = [{ id: 'shore' }];
    await create([...boat, update(`${SHORE}.name`, 'Shore'), update(`${SHORE}.phase.A.apparentPower`, 3300), update(`${SHORE}.phase.X.current`, 1)]);
    expect(rows().map(shown => shown.name)).toEqual(['Shore']);
    expect([...streams.used].filter(([, used]) => used).map(([path]) => path))
      .toEqual(['lineNeutralVoltage', 'current', 'frequency', 'realPower'].map(key => `${SHORE}.phase.A.${key}`));
  });

  it('shows a source that sends only power and frequency, or only a total', async () => {
    await create([
      update('self.electrical.ac.pv.phase.A.realPower', 640), update('self.electrical.ac.pv.phase.A.frequency', 50),
      update('self.electrical.ac.grid.total.realPower', 1200), update('self.electrical.ac.empty.name', 'Empty')
    ]);
    expect(rows().map(shown => [shown.name, shown.power, shown.side])).toEqual([['Grid', `${n(1.2, 2)}kW`, '--A'], ['Pv', '640W', '--A']]);
  });

  it('adds up the lines that send their power, with no total while one has none; the total sent goes first', async () => {
    const id = 'self.electrical.ac.inv';
    await create([update(`${id}.phase.A.realPower`, 500), update(`${id}.phase.B.realPower`, 400)]);
    expect(row('Inv').power).toBe('900W');
    push(update(`${id}.phase.B.realPower`, null));
    expect(row('Inv').power).toBe('--W');
    push(update(`${id}.phase.C.lineNeutralVoltage`, 230), update(`${id}.phase.B.realPower`, 400));
    expect(row('Inv').power).toBe('900W');
    push(update(`${id}.total.realPower`, 950));
    expect(row('Inv').power).toBe('950W');
  });

  it.each([
    ['A, b, L3', ['A', 'b', 'L3'], ['L1', 'L2', 'L3']],
    ['Line1, PHASE2, l3', ['Line1', 'PHASE2', 'l3'], ['L1', 'L2', 'L3']],
    ['0, 1, 2', ['1', '2', '0'], ['L2', 'L3', 'L1']],
    ['2, 3', ['3', '2'], ['L3', 'L2']],
    ['1, 2, 3', ['1', '2', '3'], ['L1', 'L2', 'L3']]
  ])('maps the phases %s to L1-L3, whatever order they come in', async (_, names, labels) => {
    await create(names.map((name, i) => update(`${GEN}.phase.${name}.lineNeutralVoltage`, 230 + i)));
    const expected = labels.map((label, i) => [label, `${230 + i}V`, '--A']).sort(([a], [b]) => a.localeCompare(b));
    expect(row('Generator').phases).toEqual(expected);
  });

  it('takes the values of a single-phase source without phases', async () => {
    const id = 'self.electrical.ac.inverter';
    await create([update(`${id}.voltage`, 229), update(`${id}.current`, 3.1), update(`${id}.power`, 700), update(`${id}.mode`, 'inverting')]);
    expect(row('Inverter')).toMatchObject({ power: '700W', side: `${n(3.1, 1)}A`, state: 'Inverting', details: '229V' });
  });

  it('takes lineNeutralVoltage before voltage and realPower before power', async () => {
    await create([
      update(`${SHORE}.phase.A.voltage`, 400), update(`${SHORE}.phase.A.lineNeutralVoltage`, 230),
      update(`${SHORE}.phase.A.power`, 900), update(`${SHORE}.phase.A.realPower`, 500)
    ]);
    expect(row('Shore')).toMatchObject({ power: '500W', details: '230V' });
  });

  it('shows one phase or several on the cards and the strip', async () => {
    meta[`${SHORE}.phase.A.current`] = { displayScale: { lower: 0, upper: 16 } };
    options.acLayout = 'cards';
    await create(boat);
    expect([...host().querySelectorAll('.arc-text')].map(text)).toEqual([`${n(5.62, 2)}kW3 phase`, `${n(14.1, 1)}Aof 16 A`]);
    expect([...host().querySelectorAll('widget-details')].map(text)).toEqual([`230V · ${n(50.1, 1)}Hz`, `${n(3.24, 2)}kW · 229V · ${n(50, 1)}Hz`]);
    TestBed.resetTestingModule();
    options.acLayout = 'compact';
    await create(boat);
    expect([...host().querySelectorAll('.strip-row .side')].map(text)).toEqual([`${n(50.1, 1)}Hz`, `${n(14.1, 1)} / 16 A`]);
  });

  describe('stale data', () => {
    it('does not let a stale voltage hide a live power as off', async () => {
      await create([update(`${SHORE}.phase.A.lineNeutralVoltage`, 0), update(`${SHORE}.phase.A.realPower`, 0)]);
      expect(row('Shore').off).toBe(true);
      push(staleUpdate(`${SHORE}.phase.A.lineNeutralVoltage`, 0), update(`${SHORE}.phase.A.realPower`, 700));
      expect(row('Shore')).toMatchObject({ off: false, power: '700W' });
    });

    const PHASES = ['A', 'B', 'C'].flatMap(phase => [
      update(`${GEN}.phase.${phase}.lineNeutralVoltage`, 230), update(`${GEN}.phase.${phase}.current`, 5), update(`${GEN}.phase.${phase}.realPower`, 1000)
    ]);

    it('masks a stale phase, and the total worked out from it; not a total the source sends', async () => {
      await create(PHASES);
      push(staleUpdate(`${GEN}.phase.B.realPower`, 1000), staleUpdate(`${GEN}.phase.B.current`, 5));
      expect(row('Generator')).toMatchObject({ power: `${n(3, 2)}kW`, masked: ['big', 'level-bar', 'phase-value'] });
      push(update(`${GEN}.total.realPower`, 3100));
      expect(row('Generator')).toMatchObject({ power: `${n(3.1, 2)}kW`, masked: ['level-bar', 'phase-value'] });
    });

    it('masks the arc and the average voltage of the cards when a phase is stale, not the live total', async () => {
      options.acLayout = 'cards';
      await create([...PHASES, update(`${GEN}.total.realPower`, 3000)]);
      push(staleUpdate(`${GEN}.phase.B.current`, 1), staleUpdate(`${GEN}.phase.B.lineNeutralVoltage`, 230));
      expect(masked()).toEqual(['arc-dial', 'widget-value']);
      expect(text(host().querySelector('widget-value.kip-stale-mask'))).toBe('230V');
    });

    it.each(['rows', 'cards', 'compact'])('shows one mask on a source whose readings are all stale (%s)', async layout => {
      options.acLayout = layout;
      await create(boat);
      push(...['lineNeutralVoltage', 'current', 'frequency', 'realPower'].map(key => staleUpdate(`${SHORE}.phase.A.${key}`, 60)));
      expect(masked()).toEqual([{ rows: 'erow', cards: 'ecard', compact: 'strip-row' }[layout]]);
    });
  });
});
