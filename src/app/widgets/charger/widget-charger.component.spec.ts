import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Subject } from 'rxjs';
import { WidgetChargerComponent } from './widget-charger.component';
import { PATHS } from './widget-charger.config';
import { IPathUpdateWithPath, FRESH_STALENESS } from '../../core/data/data.service';
import { WidgetRuntimeDirective } from '../../widget-kit/runtime/widget-runtime.directive';
import { WidgetDataDirective } from '../../widget-kit/runtime/widget-data.directive';
import { FakeWidgetData } from '../../../test-helpers/fake-widget-data';
import { UnitsService } from '../../core/data/units.service';
import { States } from '../../core/interfaces/signalk-interfaces';
import { formatNumber } from '../../widget-kit/text/number-format.util';
import { getElectricalWidgetFamilyDescriptor } from '../../core/contracts/electrical-widget-family.contract';

const makeUpdate = (
  path: string,
  value: unknown,
  state = States.Normal
): IPathUpdateWithPath => ({
  path,
  update: {
    data: { value, timestamp: new Date('2026-01-01T00:00:00.000Z') },
    state,
    staleness: FRESH_STALENESS,
    meta: null
  }
});

describe('WidgetChargerComponent', () => {
  let fixture: ComponentFixture<WidgetChargerComponent>;
  let liveSubject: Subject<IPathUpdateWithPath>;
  let streams: FakeWidgetData;

  const runtimeMock = { options: vi.fn() };
  const unitsMock = {
    convertToUnit: (_unit: string, value: unknown) => value,
    getDefaults: () => ({ Temperature: 'celsius' }),
    getSymbol: (measure: string) => (measure === 'celsius' ? '°C' : measure)
  };

  const setup = async (
    initialUpdates: IPathUpdateWithPath[] = [],
    options: Record<string, unknown> = {}
  ) => {
    liveSubject = new Subject<IPathUpdateWithPath>();
    runtimeMock.options.mockReturnValue(options);
    streams = new FakeWidgetData({ devices: { initial: initialUpdates, live$: liveSubject.asObservable() } });

    await TestBed.configureTestingModule({
      imports: [WidgetChargerComponent],
      providers: [
        { provide: WidgetDataDirective, useValue: streams },
        { provide: WidgetRuntimeDirective, useValue: runtimeMock },
        { provide: UnitsService, useValue: unitsMock }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(WidgetChargerComponent);
    fixture.componentRef.setInput('id', 'w-charger-1');
    fixture.componentRef.setInput('type', 'widget-charger');
    fixture.componentRef.setInput('theme', {});
    fixture.detectChanges();
  };

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('observes the charger tree', async () => {
    await setup();
    const descriptor = getElectricalWidgetFamilyDescriptor('widget-charger');
    expect(PATHS).toMatchObject({ devices: { path: `${descriptor?.selfRootPath}.*` } });
    expect(streams.observed).toEqual(['devices']);
  });

  const host = () => fixture.nativeElement as HTMLElement;
  /** The text of each element, without the spaces around it. */
  const texts = (selector: string) => [...host().querySelectorAll(selector)].map(element => element.textContent?.replace(/\s+/g, ' ').trim());
  const push = (...updates: IPathUpdateWithPath[]) => {
    updates.forEach(update => liveSubject.next(update));
    fixture.detectChanges();
  };

  it('shows the selected chargers only, and counts only what it shows for the staleness', async () => {
    await setup(
      [
        makeUpdate('self.electrical.chargers.c1.voltage', 28),
        makeUpdate('self.electrical.chargers.c2.voltage', 29),
        makeUpdate('self.electrical.chargers.c1.firmwareVersion', '1.2'),
        makeUpdate('self.electrical.chargers.c1.name', 'Main')
      ],
      { charger: { trackedDevices: [{ id: 'c1' }] } }
    );
    expect(texts('.name')).toEqual(['Main']);
    expect(streams.used.get('self.electrical.chargers.c1.voltage')).toBe(true);
    expect(streams.used.get('self.electrical.chargers.c2.voltage')).toBe(false);
    expect(streams.used.get('self.electrical.chargers.c1.firmwareVersion')).toBe(false);
    // Shown, but it never changes.
    expect(streams.used.get('self.electrical.chargers.c1.name')).toBe(false);
  });

  it('names the widget after its only charger', async () => {
    await setup([makeUpdate('self.electrical.chargers.c1.name', 'Main'), makeUpdate('self.electrical.chargers.c1.voltage', 28)]);
    expect(texts('widget-title')).toEqual(['Main']);
    push(makeUpdate('self.electrical.chargers.c2.voltage', 29));
    expect(texts('widget-title')).toEqual(['Chargers']);
    expect(texts('.name')).toEqual(['Main', 'Charger c2']);
  });

  it('shows one charger per id, from a KIP 4.8 selection with one entry per source', async () => {
    await setup([makeUpdate('self.electrical.chargers.c1.voltage', 28)], {
      charger: { trackedDevices: [{ id: 'c1', source: 'sourceA', key: 'c1||sourceA' }, { id: 'c1', source: 'sourceB', key: 'c1||sourceB' }] }
    });
    expect(texts('.name')).toEqual(['Charger c1']);
  });

  it('says so when there is no charger', async () => {
    await setup([makeUpdate('self.electrical.chargers.c7', { name: 'Main' }), makeUpdate('self.electrical.chargers.c9.customMetric', 12)]);
    expect(host().querySelector('.elec-empty')).not.toBeNull();
    push(makeUpdate('self.electrical.chargers.c1.voltage', 28));
    expect(host().querySelector('.elec-empty')).toBeNull();
  });

  it('shows the readings with their unit, each in the colour of its zone', async () => {
    await setup([
      makeUpdate('self.electrical.chargers.c1.voltage', 12),
      makeUpdate('self.electrical.chargers.c1.output.voltage', 28.24),
      makeUpdate('self.electrical.chargers.c1.current', 5, States.Alarm),
      makeUpdate('self.electrical.chargers.c1.power', 141),
      makeUpdate('self.electrical.chargers.c1.temperature', 31.2, States.Warn)
    ]);
    expect(texts('.big')).toEqual([`${formatNumber(28.2, 1)}V`]);
    expect(texts('.amps')).toEqual([`${formatNumber(5, 1)}A`]);
    expect(texts('.muted')).toEqual(['141W · 31°C']);
    const colors = [...host().querySelectorAll<HTMLElement>('widget-value')].map(value => value.style.color);
    expect(colors).toEqual(['', 'var(--kip-zone-alarm-color)', '', 'var(--kip-zone-warn-color)']);
  });

  it('works out the power from the voltage and current when the charger does not send it', async () => {
    await setup([makeUpdate('self.electrical.chargers.c1.voltage', 28)]);
    expect(texts('.amps')).toEqual(['--A']);
    expect(texts('.muted')).toEqual(['']);
    push(makeUpdate('self.electrical.chargers.c1.current', 5));
    expect(texts('.muted')).toEqual(['140W']);
  });

  it('gives the stage from the charging mode, else the mode, else the lit LEDs', async () => {
    await setup([makeUpdate('self.electrical.chargers.c1.leds.float', 1), makeUpdate('self.electrical.chargers.c1.leds.mains', true)]);
    expect(texts('.chip')).toEqual(['Float / Mains']);
    push(makeUpdate('self.electrical.chargers.c1.modeState', 'bulk'));
    expect(texts('.chip')).toEqual(['Bulk']);
    push(makeUpdate('self.electrical.chargers.c1.chargingMode', 'absorption'));
    expect(texts('.chip')).toEqual(['Absorption']);
    expect(texts('.stages .active')).toEqual(['Absorption']);
    expect(texts('.stages .done')).toEqual(['Bulk']);
  });

  it('maps Signal K and after-float stages onto the strip', async () => {
    await setup([
      makeUpdate('self.electrical.chargers.a.chargingMode', 'acceptance'),
      makeUpdate('self.electrical.chargers.b.chargingMode', 'storage'),
      makeUpdate('self.electrical.chargers.c.chargingMode', 'off')
    ], { color: 'blue' });
    const colors = [...host().querySelectorAll<HTMLElement>('.chip')].map(chip => chip.style.getPropertyValue('--chip-color'));
    expect(texts('.chip')).toEqual(['Acceptance', 'Storage', 'Off']);
    expect(host().querySelector<HTMLElement>('.elec')?.style.getPropertyValue('--value-color')).toBe('var(--kip-blue-color)');
    expect(colors).toEqual(['var(--value-color)', 'var(--value-color)', 'var(--kip-contrast-dim-color)']);
    const strips = host().querySelectorAll('.stages');
    expect(strips).toHaveLength(2);
    expect(strips[1].querySelectorAll('span.done')).toHaveLength(3);
    expect(strips[1].querySelector('span.active')).toBeNull();
  });

  it('shows the cards layout, with the same readings', async () => {
    await setup([makeUpdate('self.electrical.chargers.c1.voltage', 28)], { chargerLayout: 'cards' });
    expect(texts('.ecard .big')).toEqual([`${formatNumber(28, 1)}V`]);
    expect(texts('.ecard > div.side-strong')).toEqual(['--']);
    expect(host().querySelector('.erow')).toBeNull();
  });

  describe('stale data', () => {
    const masked = () => [...host().querySelectorAll('.kip-stale-mask')].map(element => element.textContent?.replace(/\s+/g, ' ').trim());

    it.each([['rows', '.erow'], ['cards', '.ecard']])('%s: masks each stale reading, then the charger when all are', async (chargerLayout, container) => {
      await setup([
        makeUpdate('self.electrical.chargers.c1.voltage', 28),
        makeUpdate('self.electrical.chargers.c1.current', 5),
        makeUpdate('self.electrical.chargers.c1.power', 141),
        makeUpdate('self.electrical.chargers.c1.temperature', 31),
        makeUpdate('self.electrical.chargers.c1.chargingMode', 'float')
      ], { chargerLayout });
      push(FakeWidgetData.staleUpdate('self.electrical.chargers.c1.temperature', 31));
      expect(masked()).toEqual(['31°C']);

      push(...[['voltage', 28], ['current', 5], ['power', 141], ['chargingMode', 'float']]
        .map(([key, value]) => FakeWidgetData.staleUpdate(`self.electrical.chargers.c1.${key}`, value)));
      expect(host().querySelectorAll('.kip-stale-mask')).toHaveLength(1);
      expect(host().querySelector(container)?.classList.contains('kip-stale-mask')).toBe(true);
      expect(texts('.big')).toEqual([`${formatNumber(28, 1)}V`]);
    });

    it('masks a power worked out from a stale voltage', async () => {
      await setup([makeUpdate('self.electrical.chargers.c1.voltage', 28), makeUpdate('self.electrical.chargers.c1.current', 5)]);
      push(FakeWidgetData.staleUpdate('self.electrical.chargers.c1.voltage', 28));
      expect(masked()).toEqual([`${formatNumber(28, 1)}V`, '140W']);
    });

    it('shows a live power or stage in place of the stale one it can replace', async () => {
      await setup([
        makeUpdate('self.electrical.chargers.c1.voltage', 28),
        makeUpdate('self.electrical.chargers.c1.current', 1),
        makeUpdate('self.electrical.chargers.c1.leds.float', true)
      ]);
      push(FakeWidgetData.staleUpdate('self.electrical.chargers.c1.power', 141), FakeWidgetData.staleUpdate('self.electrical.chargers.c1.chargingMode', 'bulk'));
      expect(texts('.muted')).toEqual(['28W']);
      expect(texts('.chip')).toEqual(['Float']);
      expect(masked()).toEqual([]);
    });

    it.each([['rows', '.erow'], ['cards', '.ecard']])('%s: masks a whole charger that does not send everything', async (chargerLayout, container) => {
      await setup([makeUpdate('self.electrical.chargers.c2.voltage', 27)], { chargerLayout });
      push(FakeWidgetData.staleUpdate('self.electrical.chargers.c1.voltage', 28));
      expect(host().querySelectorAll('.kip-stale-mask')).toHaveLength(1);
      expect(host().querySelector(container)?.classList.contains('kip-stale-mask')).toBe(true);
    });

    it('does not show a fault that is no longer live', async () => {
      await setup([makeUpdate('self.electrical.chargers.c1.chargingMode', 'bulk')]);
      push(FakeWidgetData.staleUpdate('self.electrical.chargers.c1.leds.overload', true));
      expect(host().querySelector<HTMLElement>('.chip')?.style.getPropertyValue('--chip-color')).toBe('var(--value-color)');
      expect(texts('.chip')).toEqual(['Bulk']);
    });

    it('never masks a live fault: the stage stays in the alarm colour', async () => {
      await setup([
        makeUpdate('self.electrical.chargers.c1.chargingMode', 'bulk'),
        makeUpdate('self.electrical.chargers.c1.leds.overload', true)
      ]);
      push(FakeWidgetData.staleUpdate('self.electrical.chargers.c1.chargingMode', 'bulk'));
      const chip = host().querySelector<HTMLElement>('.chip');
      expect(chip?.style.getPropertyValue('--chip-color')).toBe('var(--kip-zone-alarm-color)');
      expect(masked()).toEqual([]);
    });
  });
});
