import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Subject } from 'rxjs';
import { WidgetChargerComponent } from './widget-charger.component';
import { IPathUpdateWithPath, FRESH_STALENESS } from '../../core/services/data.service';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { WidgetStreamsDirective } from '../../core/directives/widget-streams.directive';
import { FakeWidgetStreams } from '../../../test-helpers/fake-widget-streams';
import { UnitsService } from '../../core/services/units.service';
import { States } from '../../core/interfaces/signalk-interfaces';
import type { ITheme } from '../../core/services/app-service';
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
  state = States.Normal,
  source?: string
): IPathUpdateWithPath => ({
  path,
  update: {
    data: { value, timestamp: new Date('2026-01-01T00:00:00.000Z') },
    state,
    staleness: FRESH_STALENESS,
    meta: null,
    ...(source ? { source } : {})
  }
});

describe('WidgetChargerComponent', () => {
  let fixture: ComponentFixture<WidgetChargerComponent>;
  let component: WidgetChargerComponent;
  let liveSubject: Subject<IPathUpdateWithPath>;
  let streams: FakeWidgetStreams;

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
    streams = new FakeWidgetStreams({ devices: { initial: initialUpdates, live$: liveSubject.asObservable() } });

    await TestBed.configureTestingModule({
      imports: [WidgetChargerComponent],
      providers: [
        { provide: WidgetStreamsDirective, useValue: streams },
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
    expect(WidgetChargerComponent.DEFAULT_CONFIG.paths).toMatchObject({ devices: { path: `${descriptor?.selfRootPath}.*`, isPathConfigurable: false } });
    expect(streams.observed).toEqual(['devices']);
  });

  it('filters visible chargers by trackedDevices', async () => {
    await setup(
      [
        makeUpdate('self.electrical.chargers.c1.voltage', 28),
        makeUpdate('self.electrical.chargers.c2.voltage', 29)
      ],
      { charger: { trackedDevices: [{ id: 'c1', source: 'default', key: 'c1||default' }] } }
    );

    const visible = (component as unknown as { visibleChargerKeys: () => string[] }).visibleChargerKeys();
    expect(visible).toEqual(['c1||default']);
  });

  it('reports a path unused when its charger is outside the selection or its key is not read', async () => {
    await setup(
      [
        makeUpdate('self.electrical.chargers.c1.voltage', 28),
        makeUpdate('self.electrical.chargers.c2.voltage', 29),
        makeUpdate('self.electrical.chargers.c1.firmwareVersion', '1.2')
      ],
      { charger: { trackedDevices: [{ id: 'c1', source: 'default', key: 'c1||default' }] } }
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
      { charger: { trackedDevices: [{ id: 'c1', source: 'default', key: 'c1||default' }] } }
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

  it('materializes separate cards for same id across different sources', async () => {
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
      }
    );

    const visible = (component as unknown as { visibleChargers: () => { id: string; source?: string | null; deviceKey?: string }[] }).visibleChargers();
    expect(visible).toHaveLength(2);
    expect(visible.find(v => v.deviceKey === 'c1||sourceA')).toBeDefined();
    expect(visible.find(v => v.deviceKey === 'c1||sourceB')).toBeDefined();

    const titles = (component as unknown as { titles: () => Record<string, string> }).titles();
    expect(titles['c1||sourceA']).toBe('Charger c1 [sourceA]');
    expect(titles['c1||sourceB']).toBe('Charger c1 [sourceB]');
  });

  it('applies source-qualified updates only to the matching tracked device key', async () => {
    await setup(
      [
        makeUpdate('self.electrical.chargers.c1.voltage', 28, States.Normal, 'sourceA'),
        makeUpdate('self.electrical.chargers.c1.voltage', 31, States.Normal, 'sourceB')
      ],
      {
        charger: {
          trackedDevices: [
            { id: 'c1', source: 'sourceA', key: 'c1||sourceA' },
            { id: 'c1', source: 'sourceB', key: 'c1||sourceB' }
          ]
        }
      }
    );

    const map = (component as unknown as {
      chargersByKey: () => Record<string, { voltage?: number | null }>;
    }).chargersByKey();

    expect(map['c1||sourceA']?.voltage).toBe(28);
    expect(map['c1||sourceB']?.voltage).toBe(31);
  });

  it('falls back to fanout when source is missing on updates', async () => {
    await setup(
      [
        makeUpdate('self.electrical.chargers.c1.voltage', 28)
      ],
      {
        charger: {
          trackedDevices: [
            { id: 'c1', source: 'sourceA', key: 'c1||sourceA' },
            { id: 'c1', source: 'sourceB', key: 'c1||sourceB' }
          ]
        }
      }
    );

    const map = (component as unknown as {
      chargersByKey: () => Record<string, { voltage?: number | null }>;
    }).chargersByKey();

    expect(map['c1||sourceA']?.voltage).toBe(28);
    expect(map['c1||sourceB']?.voltage).toBe(28);
  });

  it('derives power from voltage and current', async () => {
    await setup();

    liveSubject.next(makeUpdate('self.electrical.chargers.c1.voltage', 28));
    liveSubject.next(makeUpdate('self.electrical.chargers.c1.current', 5));

    const map = (component as unknown as { chargersByKey: () => Record<string, { power?: number }> }).chargersByKey();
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
            { id: 'orion', source: 'default', key: 'orion||default' },
            { id: 'house', source: 'default', key: 'house||default' }
          ]
        }
      }
    );

    const map = (component as unknown as {
      chargersByKey: () => Record<string, {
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
    }).chargersByKey();

    expect(map['orion||default']?.state).toBe('on');
    expect(map['orion||default']?.outputVoltage).toBe(27.8);
    expect(map['orion||default']?.voltage).toBe(27.8);
    expect(map['orion||default']?.offReason).toBe('none');
    expect(map['orion||default']?.mode).toBe('bulk');
    expect(map['orion||default']?.inputVoltage).toBe(12.4);
    expect(map['orion||default']?.error).toBe('0');

    expect(map['house||default']?.voltage).toBe(27.5);
    expect(map['house||default']?.temperature).toBe(31.2);
    expect(map['house||default']?.rawPower).toBe(300);
    expect(map['house||default']?.modeNumber).toBe(2);
    expect(map['house||default']?.mode).toBe('absorption');
    expect(map['house||default']?.ledsTemperature).toBe(true);
    expect(map['house||default']?.ledsOverload).toBe(false);
    expect(map['house||default']?.ledsMains).toBe(true);
    expect(map['house||default']?.ledsLowBattery).toBe(false);
    expect(map['house||default']?.ledsInverter).toBe(false);
    expect(map['house||default']?.ledsFloat).toBe(true);
    expect(map['house||default']?.ledsBulk).toBe(false);
    expect(map['house||default']?.ledsAbsorption).toBe(true);
    expect(map['house||default']?.chargingModeNumber).toBe(3);
    expect(map['house||default']?.chargingMode).toBe('float');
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
    const map = (component as unknown as { chargersByKey: () => Record<string, unknown> }).chargersByKey();
    expect(map['c9']).toBeUndefined();
  });
});
