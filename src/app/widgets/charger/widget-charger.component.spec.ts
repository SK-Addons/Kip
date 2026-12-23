import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Subject } from 'rxjs';
import { WidgetChargerComponent } from './widget-charger.component';
import { DEFAULT_CONFIG } from './widget-charger.config';
import { IPathUpdateWithPath, FRESH_STALENESS } from '../../core/data/data.service';
import { WidgetRuntimeDirective } from '../../core/widget/widget-runtime.directive';
import { WidgetDataDirective } from '../../core/widget/widget-data.directive';
import { FakeWidgetData } from '../../../test-helpers/fake-widget-data';
import { UnitsService } from '../../core/data/units.service';
import { States } from '../../core/interfaces/signalk-interfaces';
import type { ITheme } from '../../core/theme/theme.service';
import { getElectricalWidgetFamilyDescriptor } from '../../core/contracts/electrical-widget-family.contract';

const themeMock = {
  contrast: '#fff',
  dim: '#ccc',
  dimmer: '#999',
  color: '#fff',
  zoneNominal: '#00ff00',
  zoneWarn: '#ffaa00',
  zoneAlarm: '#ff0000',
  zoneAlert: '#ff00ff'
} as unknown as ITheme;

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
  let component: WidgetChargerComponent;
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
    component = fixture.componentInstance;
    fixture.componentRef.setInput('id', 'w-charger-1');
    fixture.componentRef.setInput('type', 'widget-charger');
    fixture.componentRef.setInput('theme', themeMock);
    fixture.detectChanges();
  };

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('observes the charger tree', async () => {
    await setup();
    const descriptor = getElectricalWidgetFamilyDescriptor('widget-charger');
    expect(DEFAULT_CONFIG.paths).toMatchObject({ devices: { path: `${descriptor?.selfRootPath}.*`, isPathConfigurable: false } });
    expect(streams.observed).toEqual(['devices']);
  });

  it('filters visible chargers by trackedDevices', async () => {
    await setup(
      [
        makeUpdate('self.electrical.chargers.c1.voltage', 28),
        makeUpdate('self.electrical.chargers.c2.voltage', 29)
      ],
      { charger: { trackedDevices: [{ id: 'c1' }] } }
    );

    const visible = (component as unknown as { visibleChargerIds: () => string[] }).visibleChargerIds();
    expect(visible).toEqual(['c1']);
  });

  it('reports a path unused when its charger is outside the selection or its key is not read', async () => {
    await setup(
      [
        makeUpdate('self.electrical.chargers.c1.voltage', 28),
        makeUpdate('self.electrical.chargers.c2.voltage', 29),
        makeUpdate('self.electrical.chargers.c1.firmwareVersion', '1.2')
      ],
      { charger: { trackedDevices: [{ id: 'c1' }] } }
    );

    expect(streams.used.get('self.electrical.chargers.c1.voltage')).toBe(true);
    expect(streams.used.get('self.electrical.chargers.c2.voltage')).toBe(false);
    expect(streams.used.get('self.electrical.chargers.c1.firmwareVersion')).toBe(false);
  });

  it('reports every charger path it reads as used when no charger is selected', async () => {
    await setup([
      makeUpdate('self.electrical.chargers.c1.voltage', 28),
      makeUpdate('self.electrical.chargers.c2.chargingMode', 'float')
    ]);

    expect(streams.used.get('self.electrical.chargers.c1.voltage')).toBe(true);
    expect(streams.used.get('self.electrical.chargers.c2.chargingMode')).toBe(true);
  });

  it('applies a descriptive path but reports it unused: its staleness does not count', async () => {
    await setup([
      makeUpdate('self.electrical.chargers.c1.name', 'Main Charger'),
      makeUpdate('self.electrical.chargers.c1.voltage', 28)
    ]);

    const visible = (component as unknown as { visibleChargers: () => { id: string; name?: string | null }[] }).visibleChargers();
    expect(visible[0]).toMatchObject({ id: 'c1', name: 'Main Charger' });
    expect(streams.used.get('self.electrical.chargers.c1.name')).toBe(false);
    expect(streams.used.get('self.electrical.chargers.c1.voltage')).toBe(true);
  });

  it('shows all discovered chargers when no trackedDevices are configured', async () => {
    await setup([
      makeUpdate('self.electrical.chargers.c1.voltage', 28),
      makeUpdate('self.electrical.chargers.c2.voltage', 29)
    ]);

    const visible = (component as unknown as { visibleChargers: () => { id: string }[] }).visibleChargers();
    expect(visible.map(v => v.id).sort()).toEqual(['c1', 'c2']);
  });

  it('falls back to showing all chargers when trackedDevices is cleared after being set', async () => {
    await setup(
      [
        makeUpdate('self.electrical.chargers.c1.voltage', 28),
        makeUpdate('self.electrical.chargers.c2.voltage', 29)
      ],
      { charger: { trackedDevices: [{ id: 'c1' }] } }
    );

    let visible = (component as unknown as { visibleChargers: () => { id: string }[] }).visibleChargers();
    expect(visible.map(v => v.id)).toEqual(['c1']);

    runtimeMock.options.mockReturnValue({ charger: { trackedDevices: [] } });
    (component as unknown as { applyConfig: (cfg: unknown) => void }).applyConfig(
      { charger: { trackedDevices: [] } }
    );

    visible = (component as unknown as { visibleChargers: () => { id: string }[] }).visibleChargers();
    expect(visible.map(v => v.id).sort()).toEqual(['c1', 'c2']);
  });

  it('shows one card per charger id, from a KIP 4.8 selection with one entry per source', async () => {
    await setup(
      [
        makeUpdate('self.electrical.chargers.c1.voltage', 28),
        makeUpdate('self.electrical.chargers.c1.current', 10)
      ],
      {
        charger: {
          trackedDevices: [
            { id: 'c1', source: 'sourceA', key: 'c1||sourceA' },
            { id: 'c1', source: 'sourceB', key: 'c1||sourceB' }
          ]
        }
      } as never
    );

    const visible = (component as unknown as { visibleChargers: () => { id: string; voltage?: number | null }[] }).visibleChargers();
    expect(visible.map(v => [v.id, v.voltage])).toEqual([['c1', 28]]);
    const items = (component as unknown as { modernItems: () => { key: string; name: string }[] }).modernItems();
    expect(items.map(i => [i.key, i.name])).toEqual([['c1', 'Charger c1']]);
  });

  it('derives power from voltage and current', async () => {
    await setup();

    liveSubject.next(makeUpdate('self.electrical.chargers.c1.voltage', 28));
    liveSubject.next(makeUpdate('self.electrical.chargers.c1.current', 5));

    const map = (component as unknown as { chargersById: () => Record<string, { power?: number }> }).chargersById();
    expect(map['c1']?.power).toBe(140);
  });

  it('applies each live charger update as it arrives', async () => {
    await setup();
    const visible = () => (component as unknown as { visibleChargers: () => { id: string; voltage?: number | null; current?: number | null; power?: number | null }[] }).visibleChargers();

    liveSubject.next(makeUpdate('self.electrical.chargers.c1.voltage', 28));
    expect(visible().map(item => item.id)).toEqual(['c1']);
    expect(visible()[0]).toMatchObject({ id: 'c1', voltage: 28 });
    expect(visible()[0]?.current).toBeUndefined();

    liveSubject.next(makeUpdate('self.electrical.chargers.c1.current', 5));
    expect(visible()[0]).toMatchObject({ id: 'c1', voltage: 28, current: 5, power: 140 });
  });

  it('shows chargers once live data arrives', async () => {
    await setup();

    liveSubject.next(makeUpdate('self.electrical.chargers.c1.name', 'Main Charger'));
    liveSubject.next(makeUpdate('self.electrical.chargers.c1.voltage', 28));
    liveSubject.next(makeUpdate('self.electrical.chargers.c1.current', 5));
    fixture.detectChanges();

    const visible = (component as unknown as { visibleChargers: () => { id: string; name?: string | null }[] }).visibleChargers();
    expect(visible).toHaveLength(1);
    expect(visible[0]).toMatchObject({ id: 'c1', name: 'Main Charger' });
  });

  it('builds layout items with the stage in the widget colour and readings in their zone colour', async () => {
    await setup([
      makeUpdate('self.electrical.chargers.c1.output.voltage', 28.24),
      makeUpdate('self.electrical.chargers.c1.current', 5, States.Alarm),
      makeUpdate('self.electrical.chargers.c1.power', 141),
      makeUpdate('self.electrical.chargers.c1.chargingMode', 'absorption'),
      makeUpdate('self.electrical.chargers.c2.leds.float', true)
    ]);

    const items = (component as unknown as {
      modernItems: () => { name: string; stageText: string; stageIndex: number; stageColor: string; voltageColor: string; currentColor: string; voltageText: string; currentText: string; extraText: string }[];
    }).modernItems();

    expect(items[0]).toMatchObject({
      name: 'Charger c1', stageText: 'Absorption', stageIndex: 1, stageColor: '#fff', voltageColor: '#fff', currentColor: '#ff0000',
      voltageText: '28.2', currentText: '5.0 A', extraText: '141 W'
    });
    expect(items[1]).toMatchObject({ stageText: 'Float', stageIndex: 2, voltageText: '--', currentColor: '#fff' });
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('.pill, .zone-cue')).toBeNull();
  });

  it('maps Signal K and after-float stages onto the strip', async () => {
    await setup([
      makeUpdate('self.electrical.chargers.a.chargingMode', 'acceptance'),
      makeUpdate('self.electrical.chargers.b.chargingMode', 'storage'),
      makeUpdate('self.electrical.chargers.c.chargingMode', 'off')
    ]);
    const items = (component as unknown as { modernItems: () => { key: string; stageText: string; stageIndex: number; stageColor: string }[] }).modernItems();
    const byKey = (k: string) => items.find(i => i.key === k);

    expect(byKey('a')).toMatchObject({ stageText: 'Acceptance', stageIndex: 1, stageColor: '#fff' });
    expect(byKey('b')).toMatchObject({ stageText: 'Storage', stageIndex: 3, stageColor: '#fff' });
    expect(byKey('c')).toMatchObject({ stageText: 'Off', stageIndex: -1, stageColor: 'var(--kip-contrast-dim-color)' });

    fixture.detectChanges();
    const strips = (fixture.nativeElement as HTMLElement).querySelectorAll('.stages');
    expect(strips).toHaveLength(2);
    expect(strips[1].querySelectorAll('span.done')).toHaveLength(3);
    expect(strips[1].querySelector('span.active')).toBeNull();
  });

  it('renders cards when the cards layout is selected', async () => {
    await setup([makeUpdate('self.electrical.chargers.c1.voltage', 28)], { chargerLayout: 'cards' });
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelectorAll('.ecard')).toHaveLength(1);
    expect(host.querySelector('.erow')).toBeNull();
  });

  it('maps extended charger key paths including nested output/input and mode/error/state fields', async () => {
    await setup(
      [
        makeUpdate('self.electrical.chargers.orion.state', 'on'),
        makeUpdate('self.electrical.chargers.orion.output.voltage', 27.8),
        makeUpdate('self.electrical.chargers.orion.offReason', 'none'),
        makeUpdate('self.electrical.chargers.orion.modeState', 'bulk'),
        makeUpdate('self.electrical.chargers.orion.input.voltage', 12.4),
        makeUpdate('self.electrical.chargers.orion.error', '0'),
        makeUpdate('self.electrical.chargers.house.voltage', 27.5),
        makeUpdate('self.electrical.chargers.house.temperature', 31.2),
        makeUpdate('self.electrical.chargers.house.power', 300),
        makeUpdate('self.electrical.chargers.house.name', 'House Charger'),
        makeUpdate('self.electrical.chargers.house.modeNumber', 2),
        makeUpdate('self.electrical.chargers.house.mode', 'absorption'),
        makeUpdate('self.electrical.chargers.house.leds.temperature', true),
        makeUpdate('self.electrical.chargers.house.leds.overload', false),
        makeUpdate('self.electrical.chargers.house.leds.mains', true),
        makeUpdate('self.electrical.chargers.house.leds.lowBattery', false),
        makeUpdate('self.electrical.chargers.house.leds.inverter', false),
        makeUpdate('self.electrical.chargers.house.leds.float', true),
        makeUpdate('self.electrical.chargers.house.leds.bulk', false),
        makeUpdate('self.electrical.chargers.house.leds.absorption', true),
        makeUpdate('self.electrical.chargers.house.current', 10),
        makeUpdate('self.electrical.chargers.house.chargingModeNumber', 3),
        makeUpdate('self.electrical.chargers.house.chargingMode', 'float')
      ],
      {
        charger: {
          trackedDevices: [
            { id: 'orion' },
            { id: 'house' }
          ]
        }
      }
    );

    const map = (component as unknown as {
      chargersById: () => Record<string, {
        state?: string | null;
        outputVoltage?: number | null;
        voltage?: number | null;
        offReason?: string | null;
        mode?: string | null;
        inputVoltage?: number | null;
        error?: string | null;
        temperature?: number | null;
        rawPower?: number | null;
        modeNumber?: number | null;
        chargingModeNumber?: number | null;
        chargingMode?: string | null;
        ledsTemperature?: boolean | null;
        ledsOverload?: boolean | null;
        ledsMains?: boolean | null;
        ledsLowBattery?: boolean | null;
        ledsInverter?: boolean | null;
        ledsFloat?: boolean | null;
        ledsBulk?: boolean | null;
        ledsAbsorption?: boolean | null;
      }>;
    }).chargersById();

    expect(map['orion']?.state).toBe('on');
    expect(map['orion']?.outputVoltage).toBe(27.8);
    expect(map['orion']?.voltage).toBe(27.8);
    expect(map['orion']?.offReason).toBe('none');
    expect(map['orion']?.mode).toBe('bulk');
    expect(map['orion']?.inputVoltage).toBe(12.4);
    expect(map['orion']?.error).toBe('0');

    expect(map['house']?.voltage).toBe(27.5);
    expect(map['house']?.temperature).toBe(31.2);
    expect(map['house']?.rawPower).toBe(300);
    expect(map['house']?.modeNumber).toBe(2);
    expect(map['house']?.mode).toBe('absorption');
    expect(map['house']?.ledsTemperature).toBe(true);
    expect(map['house']?.ledsOverload).toBe(false);
    expect(map['house']?.ledsMains).toBe(true);
    expect(map['house']?.ledsLowBattery).toBe(false);
    expect(map['house']?.ledsInverter).toBe(false);
    expect(map['house']?.ledsFloat).toBe(true);
    expect(map['house']?.ledsBulk).toBe(false);
    expect(map['house']?.ledsAbsorption).toBe(true);
    expect(map['house']?.chargingModeNumber).toBe(3);
    expect(map['house']?.chargingMode).toBe('float');
  });

  it('does not create a snapshot from root-node updates (no leaf key)', async () => {
    await setup([
      makeUpdate('self.electrical.chargers.c7', { name: 'Main Charger' })
    ]);

    // Parser requires id + key; root-node paths with no dot after id are dropped
    const visible = (component as unknown as { visibleChargers: () => { id: string }[] }).visibleChargers();
    expect(visible.length).toBe(0);
  });

  it('does not create a snapshot when first key is unrecognized', async () => {
    await setup([
      makeUpdate('self.electrical.chargers.c9.customMetric', 12)
    ]);

    // applyValue returns false for unrecognized keys — no snapshot materialized
    const map = (component as unknown as { chargersById: () => Record<string, unknown> }).chargersById();
    expect(map['c9']).toBeUndefined();
  });
});
