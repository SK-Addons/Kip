import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { Subject } from 'rxjs';
import { WidgetSolarChargerComponent } from './widget-solar-charger.component';
import { IPathUpdateWithPath, FRESH_STALENESS } from '../../core/services/data.service';
import { WidgetStreamsDirective } from '../../core/directives/widget-streams.directive';
import { FakeWidgetStreams } from '../../../test-helpers/fake-widget-streams';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { UnitsService } from '../../core/services/units.service';
import { States } from '../../core/interfaces/signalk-interfaces';
import type { ITheme } from '../../core/services/app-service';

describe('WidgetSolarChargerComponent', () => {
  let fixture: ComponentFixture<WidgetSolarChargerComponent>;
  let component: WidgetSolarChargerComponent;
  let liveSubject: Subject<IPathUpdateWithPath>;
  let streams: FakeWidgetStreams;

  let runtimeOptions: {
    color?: string;
    ignoreZones?: boolean;
    solarCharger?: {
      trackedDevices?: { id: string; source: string; key: string }[];
      optionsById?: Record<string, { arrayRatedPowerW?: number | null }>;
    };
  };

  const runtimeMock = {
    options: () => runtimeOptions
  };

  const unitsMock = {
    convertToUnit: (_unit: string, value: unknown) => value,
    getDefaults: () => ({ Temperature: 'celsius' }),
    getSymbol: (measure: string) => (measure === 'celsius' ? '°C' : measure)
  };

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
    value: string | number | boolean | null,
    state = States.Normal
  ): IPathUpdateWithPath => ({
    path,
    update: {
      data: { value, timestamp: new Date('2026-01-01T00:00:00.000Z') },
      state,
      staleness: FRESH_STALENESS, meta: null
    }
  });

  beforeEach(async () => {
    liveSubject = new Subject<IPathUpdateWithPath>();
    runtimeOptions = {
      solarCharger: {
        trackedDevices: [],
        optionsById: {}
      }
    };

    streams = new FakeWidgetStreams({ devices: {
      initial: [
        makeUpdate('self.electrical.solar.sc1.voltage', 14.2),
        makeUpdate('self.electrical.solar.sc2.voltage', 14.4)
      ],
      live$: liveSubject.asObservable()
    } });

    await TestBed.configureTestingModule({
      imports: [WidgetSolarChargerComponent],
      providers: [
        { provide: WidgetRuntimeDirective, useValue: runtimeMock },
        { provide: UnitsService, useValue: unitsMock }
      ]
    })
      // Each created component gets the streams set just before its creation.
      .overrideComponent(WidgetSolarChargerComponent, {
        add: { providers: [{ provide: WidgetStreamsDirective, useFactory: () => streams }] }
      })
      .compileComponents();

    fixture = TestBed.createComponent(WidgetSolarChargerComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('id', 'w-solar-1');
    fixture.componentRef.setInput('type', 'widget-solar-charger');
    fixture.componentRef.setInput('theme', themeMock);
  });

  interface Item {
    name: string; stateText: string; stateColor: string; powerColor: string; panelSubColor: string; batteryMainColor: string; powerText: string; ratedText: string;
    panelMain: string; panelSub: string; batteryMain: string; batterySub: string; loadText: string;
  }
  const itemFor = (key: string): Item | undefined =>
    (component as unknown as { modernItems: () => (Item & { key: string })[] }).modernItems().find(i => i.key === key);

  it('paints the initial cached paths at once, then applies each live update', () => {
    fixture.detectChanges();

    expect(WidgetSolarChargerComponent.DEFAULT_CONFIG.paths).toMatchObject({ devices: { path: 'self.electrical.solar.*', isPathConfigurable: false } });
    expect(streams.observed).toContain('devices');
    const discovered = () => (component as unknown as { discoveredSolarIds: () => string[] }).discoveredSolarIds();
    expect(discovered()).toEqual(['sc1', 'sc2']);

    liveSubject.next(makeUpdate('self.electrical.solar.sc3.voltage', 14.5));
    liveSubject.next(makeUpdate('self.electrical.solar.sc1.voltage', 13.1));

    expect(discovered()).toEqual(['sc1', 'sc2', 'sc3']);
    expect(itemFor('sc3')?.batterySub).toBe('14.5 V');
    expect(itemFor('sc1')?.batterySub).toBe('13.1 V');
  });

  it('shows all discovered chargers when no trackedDevices are configured', () => {
    fixture.detectChanges();

    const visible = (component as unknown as {
      visibleSolarUnits: () => { id: string }[];
    }).visibleSolarUnits();

    expect(visible.map(item => item.id).sort()).toEqual(['sc1', 'sc2']);
  });

  it('materializes separate cards for same id across different sources when trackedDevices are configured', () => {
    runtimeOptions.solarCharger = {
      trackedDevices: [
        { id: 'sc1', source: 'sourceA', key: 'sc1||sourceA' },
        { id: 'sc1', source: 'sourceB', key: 'sc1||sourceB' }
      ],
      optionsById: {}
    };

    fixture.detectChanges();

    const visible = (component as unknown as {
      visibleSolarUnits: () => { id: string; source?: string | null; deviceKey?: string }[];
    }).visibleSolarUnits();

    expect(visible).toHaveLength(2);
    expect(visible.find(item => item.deviceKey === 'sc1||sourceA')).toBeDefined();
    expect(visible.find(item => item.deviceKey === 'sc1||sourceB')).toBeDefined();

    expect(itemFor('sc1||sourceA')).toBeDefined();
    expect(itemFor('sc1||sourceB')).toBeDefined();

    // A charger outside the selection, and a key the widget does not read, do not count as used.
    liveSubject.next(makeUpdate('self.electrical.solar.sc1.voltage', 14.3));
    liveSubject.next(makeUpdate('self.electrical.solar.sc2.voltage', 14.5));
    liveSubject.next(makeUpdate('self.electrical.solar.sc1.unsupportedMetric', 1));
    expect(streams.used.get('self.electrical.solar.sc1.voltage')).toBe(true);
    expect(streams.used.get('self.electrical.solar.sc2.voltage')).toBe(false);
    expect(streams.used.get('self.electrical.solar.sc1.unsupportedMetric')).toBe(false);
  });

  it('falls back to showing all discovered chargers when trackedDevices is cleared after being set', () => {
    runtimeOptions.solarCharger = {
      trackedDevices: [{ id: 'sc1', source: 'default', key: 'sc1||default' }],
      optionsById: {}
    };

    fixture.detectChanges();

    let visible = (component as unknown as {
      visibleSolarUnits: () => { id: string }[];
    }).visibleSolarUnits();
    expect(visible.map(item => item.id)).toEqual(['sc1']);

    runtimeOptions.solarCharger = {
      trackedDevices: [],
      optionsById: {}
    };

    (component as unknown as { applyConfig: (cfg: unknown) => void }).applyConfig({
      solarCharger: runtimeOptions.solarCharger
    });

    visible = (component as unknown as {
      visibleSolarUnits: () => { id: string }[];
    }).visibleSolarUnits();
    expect(visible.map(item => item.id).sort()).toEqual(['sc1', 'sc2']);
  });

  it('uses runtime-provided colorRole and ignoreZones values', () => {
    runtimeOptions.color = 'contrast';
    runtimeOptions.ignoreZones = false;
    fixture.detectChanges();

    const colorRole = (component as unknown as { colorRole: () => string }).colorRole();
    const ignoreZones = (component as unknown as { ignoreZones: () => boolean }).ignoreZones();

    expect(colorRole).toBe('contrast');
    expect(ignoreZones).toBe(false);
  });

  it('keeps zero numeric values visible, including the load line', () => {
    streams = new FakeWidgetStreams({ devices: {
      initial: [
        makeUpdate('self.electrical.solar.sc1.controllerMode', 'bulk'),
        makeUpdate('self.electrical.solar.sc1.current', 0),
        makeUpdate('self.electrical.solar.sc1.voltage', 0),
        makeUpdate('self.electrical.solar.sc1.temperature', 0),
        makeUpdate('self.electrical.solar.sc1.panelVoltage', 0),
        makeUpdate('self.electrical.solar.sc1.panelCurrent', 0),
        makeUpdate('self.electrical.solar.sc1.panelTemperature', 0),
        makeUpdate('self.electrical.solar.sc1.load', false),
        makeUpdate('self.electrical.solar.sc1.loadCurrent', 0)
      ],
      live$: liveSubject.asObservable()
    } });

    fixture = TestBed.createComponent(WidgetSolarChargerComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('id', 'w-solar-2');
    fixture.componentRef.setInput('type', 'widget-solar-charger');
    fixture.componentRef.setInput('theme', themeMock);

    fixture.detectChanges();

    expect(itemFor('sc1')).toMatchObject({
      stateText: 'Bulk',
      panelMain: '0.0 V',
      panelSub: '0.0 A · 0 W',
      batteryMain: '0.0 A',
      batterySub: '0.0 V · 0.0 °C',
      loadText: 'Load Off · 0.0 A'
    });
  });

  it('shows the state in the widget colour and the panel power alarm as a zone cue', () => {
    runtimeOptions.color = 'contrast';
    runtimeOptions.ignoreZones = false;

    streams = new FakeWidgetStreams({ devices: {
      initial: [
        makeUpdate('self.electrical.solar.sc1.controllerMode', 'bulk'),
        makeUpdate('self.electrical.solar.sc1.panelPower', 1200, States.Alarm),
        makeUpdate('self.electrical.solar.sc1.panelCurrent', 18, States.Warn),
        makeUpdate('self.electrical.solar.sc1.current', 30, States.Nominal)
      ],
      live$: liveSubject.asObservable()
    } });

    fixture = TestBed.createComponent(WidgetSolarChargerComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('id', 'w-solar-4');
    fixture.componentRef.setInput('type', 'widget-solar-charger');
    fixture.componentRef.setInput('theme', themeMock);

    fixture.detectChanges();

    expect(itemFor('sc1')).toMatchObject({
      stateText: 'Bulk', stateColor: '#fff', powerColor: themeMock.zoneAlarm, panelSubColor: themeMock.zoneWarn, batteryMainColor: themeMock.zoneNominal
    });
    expect((fixture.nativeElement as HTMLElement).querySelector('.pill, .zone-cue')).toBeNull();
    expect(itemFor('sc1')?.powerText).toBe('1200');
  });

  it('rejects root-only solar id paths in runtime parsing', () => {
    streams = new FakeWidgetStreams({ devices: {
      initial: [
        makeUpdate('self.electrical.solar.power', 1)
      ],
      live$: liveSubject.asObservable()
    } });

    fixture = TestBed.createComponent(WidgetSolarChargerComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('id', 'w-solar-root-only');
    fixture.componentRef.setInput('type', 'widget-solar-charger');
    fixture.componentRef.setInput('theme', themeMock);

    fixture.detectChanges();

    expect((component as unknown as { discoveredSolarIds: () => string[] }).discoveredSolarIds()).toEqual([]);
    expect((component as unknown as { visibleSolarUnits: () => unknown[] }).visibleSolarUnits()).toEqual([]);
  });

  it('accepts positional ids with metric suffix and safely ignores unsupported metric keys', () => {
    streams = new FakeWidgetStreams({ devices: {
      initial: [
        makeUpdate('self.electrical.solar.power.generated.today', 42)
      ],
      live$: liveSubject.asObservable()
    } });

    fixture = TestBed.createComponent(WidgetSolarChargerComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('id', 'w-solar-positional');
    fixture.componentRef.setInput('type', 'widget-solar-charger');
    fixture.componentRef.setInput('theme', themeMock);

    fixture.detectChanges();

    expect((component as unknown as { discoveredSolarIds: () => string[] }).discoveredSolarIds()).toEqual(['power']);
    expect((component as unknown as { visibleSolarUnits: () => unknown[] }).visibleSolarUnits()).toEqual([]);
  });

  it('uses the flow layout with yield bars by default', () => {
    runtimeOptions.solarCharger = { trackedDevices: [], optionsById: { sc1: { arrayRatedPowerW: 400 } } };
    fixture.detectChanges();

    expect(itemFor('sc1')?.ratedText).toBe('of 400 W');
    expect(itemFor('sc2')?.ratedText).toBe('');
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelectorAll('.flow')).toHaveLength(2);
    expect(host.querySelectorAll('.yield')).toHaveLength(2);
    expect(host.querySelector('.arc')).toBeNull();
  });

  it('fills the arc against the array rating, else today\'s peak', () => {
    streams = new FakeWidgetStreams({ devices: {
      initial: [
        makeUpdate('self.electrical.solar.sc1.panelPower', 300),
        makeUpdate('self.electrical.solar.sc2.panelPower', 120)
      ],
      live$: liveSubject.asObservable()
    } });
    runtimeOptions.solarCharger = { trackedDevices: [], optionsById: { sc1: { arrayRatedPowerW: 400 } } };
    (runtimeOptions as Record<string, unknown>)['solarLayout'] = 'arc';
    fixture = TestBed.createComponent(WidgetSolarChargerComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('id', 'w-solar-arc');
    fixture.componentRef.setInput('type', 'widget-solar-charger');
    fixture.componentRef.setInput('theme', themeMock);
    fixture.detectChanges();

    const arcItem = (key: string) => (component as unknown as { modernItems: () => { key: string; arcPct: number; scaleText: string }[] })
      .modernItems().find(i => i.key === key);
    expect(arcItem('sc1')).toMatchObject({ arcPct: 75, scaleText: 'of 400 W' });
    // No rating: the peak so far is the current reading.
    expect(arcItem('sc2')).toMatchObject({ arcPct: 100, scaleText: 'peak 120 W' });

    liveSubject.next(makeUpdate('self.electrical.solar.sc2.panelPower', 60));
    fixture.detectChanges();
    expect(arcItem('sc2')).toMatchObject({ arcPct: 50, scaleText: 'peak 120 W' });

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelectorAll('.arc')).toHaveLength(2);
    expect(host.querySelector('.flow')).toBeNull();
  });

  it('normalizes controller.* sub-path prefix so nested Signal K paths apply metric values correctly', () => {
    streams = new FakeWidgetStreams({ devices: {
      initial: [
        makeUpdate('self.electrical.solar.bimini.controller.temperature', 38.5),
        makeUpdate('self.electrical.solar.bimini.controller.panelVoltage', 24.1),
        makeUpdate('self.electrical.solar.bimini.controller.panelCurrent', 8.3),
        makeUpdate('self.electrical.solar.bimini.controller.voltage', 13.8),
        makeUpdate('self.electrical.solar.bimini.controller.current', 12.0)
      ],
      live$: liveSubject.asObservable()
    } });

    fixture = TestBed.createComponent(WidgetSolarChargerComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('id', 'w-solar-bimini');
    fixture.componentRef.setInput('type', 'widget-solar-charger');
    fixture.componentRef.setInput('theme', themeMock);

    fixture.detectChanges();

    expect((component as unknown as { discoveredSolarIds: () => string[] }).discoveredSolarIds()).toEqual(['bimini']);

    expect(itemFor('bimini')).toMatchObject({
      panelMain: '24.1 V',
      panelSub: '8.3 A · 200 W',
      batteryMain: '12.0 A',
      batterySub: '13.8 V · 38.5 °C'
    });
  });

  it('maps solar.power nested paths to panel power when available', () => {
    streams = new FakeWidgetStreams({ devices: {
      initial: [
        makeUpdate('self.electrical.solar.bimini.solar.power', 512, States.Warn)
      ],
      live$: liveSubject.asObservable()
    } });

    fixture = TestBed.createComponent(WidgetSolarChargerComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('id', 'w-solar-power');
    fixture.componentRef.setInput('type', 'widget-solar-charger');
    fixture.componentRef.setInput('theme', themeMock);

    fixture.detectChanges();

    expect(itemFor('bimini')?.powerText).toBe('512');
    expect(itemFor('bimini')).toMatchObject({ powerColor: themeMock.zoneWarn });
  });
});
