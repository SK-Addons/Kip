import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Subject } from 'rxjs';
import { WidgetAlternatorComponent } from './widget-alternator.component';
import { DEFAULT_CONFIG } from './widget-alternator.config';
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
    staleness: FRESH_STALENESS, meta: null
  }
});

describe('WidgetAlternatorComponent', () => {
  let fixture: ComponentFixture<WidgetAlternatorComponent>;
  let component: WidgetAlternatorComponent;
  let liveSubject: Subject<IPathUpdateWithPath>;
  let streams: FakeWidgetData;

  const runtimeMock = { options: vi.fn() };
  const unitsMock = {
    convertToUnit: (_unit: string, value: unknown) => value,
    getDefaults: () => ({ Temperature: 'celsius' }),
    getSymbol: () => '°C'
  };

  const setup = async (
    initialUpdates: IPathUpdateWithPath[] = [],
    options: Record<string, unknown> = {}
  ) => {
    liveSubject = new Subject<IPathUpdateWithPath>();
    runtimeMock.options.mockReturnValue(options);
    streams = new FakeWidgetData({ devices: { initial: initialUpdates, live$: liveSubject.asObservable() } });

    await TestBed.configureTestingModule({
      imports: [WidgetAlternatorComponent],
      providers: [
        { provide: WidgetDataDirective, useValue: streams },
        { provide: WidgetRuntimeDirective, useValue: runtimeMock },
        { provide: UnitsService, useValue: unitsMock }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(WidgetAlternatorComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('id', 'w-alternator-1');
    fixture.componentRef.setInput('type', 'widget-alternator');
    fixture.componentRef.setInput('theme', themeMock);
    fixture.detectChanges();
  };

  afterEach(() => {
    vi.useRealTimers();
    TestBed.resetTestingModule();
  });

  it('observes the alternator path tree', async () => {
    await setup();
    const descriptor = getElectricalWidgetFamilyDescriptor('widget-alternator');
    expect(DEFAULT_CONFIG.paths).toMatchObject({ devices: { path: `${descriptor?.selfRootPath}.*`, isPathConfigurable: false } });
    expect(streams.observed).toEqual(['devices']);
  });

  it('does not process non-self electrical alternator prefix', async () => {
    await setup([
      makeUpdate('electrical.alternators.a1.voltage', 14.2)
    ]);

    const visible = (component as unknown as { visibleAlternatorIds: () => string[] }).visibleAlternatorIds();
    expect(visible).toEqual([]);

    const map = (component as unknown as { alternatorsById: () => Record<string, { voltage?: number | null }> }).alternatorsById();
    expect(map.a1).toBeUndefined();
  });



  it('filters visible alternators by trackedDevices', async () => {
    await setup(
      [
        makeUpdate('self.electrical.alternators.a1.voltage', 14.2),
        makeUpdate('self.electrical.alternators.a2.voltage', 14.1)
      ],
      { alternator: { trackedDevices: [{ id: 'a1' }] } }
    );

    const visible = (component as unknown as { visibleAlternatorIds: () => string[] }).visibleAlternatorIds();
    expect(visible).toEqual(['a1']);
    expect(streams.used.get('self.electrical.alternators.a1.voltage')).toBe(true);
    expect(streams.used.get('self.electrical.alternators.a2.voltage')).toBe(false);
  });

  it('shows all discovered alternators when no trackedDevices are configured', async () => {
    await setup([
      makeUpdate('self.electrical.alternators.a1.voltage', 14.2),
      makeUpdate('self.electrical.alternators.a2.voltage', 14.1)
    ]);

    const visible = (component as unknown as { visibleAlternators: () => { id: string }[] }).visibleAlternators();
    expect(visible.map(v => v.id).sort()).toEqual(['a1', 'a2']);
  });

  it('falls back to showing all alternators when trackedDevices is cleared after being set', async () => {
    await setup(
      [
        makeUpdate('self.electrical.alternators.a1.voltage', 14.2),
        makeUpdate('self.electrical.alternators.a2.voltage', 14.1)
      ],
      { alternator: { trackedDevices: [{ id: 'a1' }] } }
    );

    let visible = (component as unknown as { visibleAlternators: () => { id: string }[] }).visibleAlternators();
    expect(visible.map(v => v.id)).toEqual(['a1']);

    runtimeMock.options.mockReturnValue({ alternator: { trackedDevices: [] } });
    (component as unknown as { applyConfig: (cfg: unknown) => void }).applyConfig(
      { alternator: { trackedDevices: [] } }
    );

    visible = (component as unknown as { visibleAlternators: () => { id: string }[] }).visibleAlternators();
    expect(visible.map(v => v.id).sort()).toEqual(['a1', 'a2']);
  });

  it('shows one card per alternator id, from a KIP 4.8 selection with one entry per source', async () => {
    await setup(
      [
        makeUpdate('self.electrical.alternators.a1.voltage', 14.2),
        makeUpdate('self.electrical.alternators.a1.current', 45)
      ],
      {
        alternator: {
          trackedDevices: [
            { id: 'a1', source: 'sourceA', key: 'a1||sourceA' },
            { id: 'a1', source: 'sourceB', key: 'a1||sourceB' }
          ]
        }
      } as never
    );

    const visible = (component as unknown as { visibleAlternators: () => { id: string; voltage?: number | null }[] }).visibleAlternators();
    expect(visible.map(v => [v.id, v.voltage])).toEqual([['a1', 14.2]]);
  });

  it('parses alternator voltage and current keys', async () => {
    await setup([
      makeUpdate('self.electrical.alternators.a1.voltage', 14.2),
      makeUpdate('self.electrical.alternators.a1.current', 45)
    ]);

    const map = (component as unknown as { alternatorsById: () => Record<string, { voltage?: number | null; current?: number | null }> }).alternatorsById();
    expect(map.a1?.voltage).toBe(14.2);
    expect(map.a1?.current).toBe(45);
  });

  it('derives power from voltage and current', async () => {
    await setup();

    liveSubject.next(makeUpdate('self.electrical.alternators.a1.voltage', 14.2));
    liveSubject.next(makeUpdate('self.electrical.alternators.a1.current', 45));

    const map = (component as unknown as { alternatorsById: () => Record<string, { power?: number | null }> }).alternatorsById();
    expect(map.a1?.power).toBeCloseTo(639);
  });

  it('captures revolutions and fieldDrive', async () => {
    await setup([
      makeUpdate('self.electrical.alternators.a1.revolutions', 50),
      makeUpdate('self.electrical.alternators.a1.fieldDrive', 63)
    ]);

    const map = (component as unknown as { alternatorsById: () => Record<string, { revolutions?: number | null; fieldDrive?: number | null }> }).alternatorsById();
    expect(map.a1?.revolutions).toBe(50);
    expect(map.a1?.fieldDrive).toBe(63);
  });

  it('applies each live update as it arrives', async () => {
    await setup();
    const visible = () => (component as unknown as { visibleAlternators: () => { id: string; voltage?: number | null; current?: number | null }[] }).visibleAlternators();

    liveSubject.next(makeUpdate('self.electrical.alternators.a1.voltage', 14.2));
    expect(visible()[0]).toMatchObject({ id: 'a1', voltage: 14.2 });
    expect(visible()[0]?.current).toBeUndefined();

    liveSubject.next(makeUpdate('self.electrical.alternators.a1.current', 45));
    expect(visible()[0]).toMatchObject({ id: 'a1', voltage: 14.2, current: 45 });
  });

  it('renders after live data arrives once svg is initialized', async () => {
    vi.useFakeTimers();
    await setup();

    liveSubject.next(makeUpdate('self.electrical.alternators.a1.name', 'Main Alternator'));
    liveSubject.next(makeUpdate('self.electrical.alternators.a1.voltage', 14.2));
    liveSubject.next(makeUpdate('self.electrical.alternators.a1.current', 45));

    await vi.runAllTimersAsync();
    fixture.detectChanges();

    const visible = (component as unknown as { visibleAlternators: () => { id: string; name?: string | null }[] }).visibleAlternators();
    expect(visible).toHaveLength(1);
    expect(visible[0]).toMatchObject({ id: 'a1', name: 'Main Alternator' });
  });

  it('uses compact mode metrics when display mode is compact', async () => {
    await setup(
      [
        makeUpdate('self.electrical.alternators.a1.voltage', 14.2),
        makeUpdate('self.electrical.alternators.a1.current', 45),
        makeUpdate('self.electrical.alternators.a1.revolutions', 50),
        makeUpdate('self.electrical.alternators.a1.fieldDrive', 63)
      ],
      {
        alternator: {
          trackedDevices: [{ id: 'a1' }],
          cardMode: {
            displayMode: 'compact',
            metrics: ['voltage', 'revolutions', 'fieldDrive']
          }
        }
      }
    );

    const models = (component as unknown as { displayModels: () => Record<string, { metricsLineOne: string; metricsLineTwo: string }> }).displayModels();
    const metricText = `${models['a1']?.metricsLineOne ?? ''} ${models['a1']?.metricsLineTwo ?? ''}`;
    expect(metricText).toContain('V ');
    expect(metricText).toContain('RPM ');
    expect(metricText).toContain('FD ');
  });

  it('uses compact mode when displayMode is compact', async () => {
    await setup(
      [
        makeUpdate('self.electrical.alternators.a1.voltage', 14.2),
        makeUpdate('self.electrical.alternators.a1.revolutions', 50)
      ],
      {
        alternator: {
          trackedDevices: [{ id: 'a1' }],
          cardMode: {
            displayMode: 'compact',
            metrics: ['voltage', 'revolutions']
          }
        }
      }
    );

    const compact = (component as unknown as { isCompactCardMode: () => boolean }).isCompactCardMode();
    expect(compact).toBe(true);
  });

  it('does not create a snapshot for unrecognized path keys', async () => {
    await setup([
      makeUpdate('self.electrical.alternators.a1.customMetric', 12)
    ]);

    const map = (component as unknown as { alternatorsById: () => Record<string, unknown> }).alternatorsById();
    expect(map.a1).toBeUndefined();
    expect(streams.used.get('self.electrical.alternators.a1.customMetric')).toBe(false);
  });

  it('does not process paths with wrong family prefix', async () => {
    await setup([
      makeUpdate('self.electrical.chargers.c1.voltage', 14.2)
    ]);

    const map = (component as unknown as { alternatorsById: () => Record<string, unknown> }).alternatorsById();
    expect(map.c1).toBeUndefined();
  });
});
