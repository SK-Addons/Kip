import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { Subject } from 'rxjs';
import { WidgetTanksComponent } from './widget-tanks.component';
import { IPathUpdateWithPath, FRESH_STALENESS } from '../../core/services/data.service';
import { WidgetDataDirective } from '../../core/directives/widget-data.directive';
import { FakeWidgetData } from '../../../test-helpers/fake-widget-data';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { UnitsService } from '../../core/services/units.service';
import { States, TState } from '../../core/interfaces/signalk-interfaces';
import type { ITheme } from '../../core/services/app-service';
import type { TankView } from './widget-tanks.types';

describe('WidgetTanksComponent', () => {
  let fixture: ComponentFixture<WidgetTanksComponent>;
  let component: WidgetTanksComponent;
  let live: Subject<IPathUpdateWithPath>;
  let streams: FakeWidgetData;

  const options = {
    ignoreZones: false,
    tankLayout: 'columns' as string,
    tank: { trackedDevices: [] as { id: string }[] }
  };
  const meta: Record<string, unknown> = {};
  /** Signal K metadata arriving after the values: the path's update arrives again with it. */
  const setMeta = (path: string, value: unknown) => {
    meta[path] = value;
    streams.metaChanged(path);
  };
  const units = {
    convertToUnit: (unit: string, v: number) => unit === 'liter' ? v * 1000 : unit === 'gallon' ? v * 264.172 : v,
    getDefaults: () => ({ Volume: 'liter' }),
    getSymbol: (unit: string) => ({ celsius: '°C', percent: '%', Hours: 'h', liter: 'L', gallon: 'gal' } as Record<string, string>)[unit] ?? unit,
  };
  const theme = {
    contrast: '#fff', contrastDim: '#aaa', contrastDimmer: '#555',
    orange: '#ff8a3d', orangeDim: '#da986f', orangeDimmer: '#573929',
    yellow: '#ffd400', yellowDim: '#e0c24a', yellowDimmer: '#5a4c1f',
    blue: '#4c9bff', blueDim: '#6fa2e4', blueDimmer: '#253e5f',
    purple: '#9a7bf0', purpleDim: '#9e8fdb', purpleDimmer: '#3b355b',
    grey: '#8c99ab', greyDim: '#95a1b1', greyDimmer: '#373e48',
    zoneNominal: '#4c9bff', zoneAlert: '#f2c230', zoneWarn: '#ff8a3d', zoneAlarm: '#f0524d', zoneEmergency: '#ff2d2d'
  } as unknown as ITheme;

  const update = (path: string, value: unknown, state: TState = States.Normal): IPathUpdateWithPath => ({
    path,
    update: { data: { value, timestamp: new Date('2026-01-01T00:00:00Z') }, state, staleness: FRESH_STALENESS, meta: null }
  });
  const boat = [
    update('self.tanks.blackWater.0.currentLevel', 0.86, States.Warn),
    update('self.tanks.blackWater.0.capacity', 0.08),
    update('self.tanks.freshWater.0.currentLevel', 0.72),
    update('self.tanks.freshWater.0.capacity', 0.4),
    update('self.tanks.fuel.0.currentLevel', 0.18, States.Alert),
    update('self.tanks.fuel.0.capacity', 0.69),
    update('self.tanks.fuel.1.currentLevel', 0.5),
  ];

  const create = async (initial: IPathUpdateWithPath[]) => {
    live = new Subject<IPathUpdateWithPath>();
    streams = new FakeWidgetData({ devices: { initial, live$: live.asObservable() } }, path => meta[path] ?? null);
    await TestBed.configureTestingModule({
      imports: [WidgetTanksComponent],
      providers: [
        { provide: WidgetDataDirective, useValue: streams },
        { provide: WidgetRuntimeDirective, useValue: { options: () => options } },
        { provide: UnitsService, useValue: units },
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(WidgetTanksComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('id', 'w-tanks');
    fixture.componentRef.setInput('type', 'widget-tanks');
    fixture.componentRef.setInput('theme', theme);
    fixture.detectChanges();
  };
  const views = () => (component as unknown as { views: () => TankView[] }).views();

  beforeEach(() => {
    TestBed.resetTestingModule();
    options.ignoreZones = false;
    options.tank.trackedDevices = [];
    for (const k of Object.keys(meta)) delete meta[k];
  });

  it('discovers tanks and orders them fuel, water, grey, black', async () => {
    await create(boat);
    expect(WidgetTanksComponent.DEFAULT_CONFIG.paths).toMatchObject({ devices: { path: 'self.tanks.*', isPathConfigurable: false } });
    expect(streams.observed).toContain('devices');
    expect(views().map(t => t.id)).toEqual(['fuel.0', 'fuel.1', 'freshWater.0', 'blackWater.0']);
  });

  it('names tanks by type, numbering only when a type has several', async () => {
    await create(boat);
    expect(views().map(t => t.name)).toEqual(['Fuel 0', 'Fuel 1', 'Water', 'Black']);
  });

  it('prefers the Signal K display name, then the published name', async () => {
    meta['self.tanks.fuel.1.currentLevel'] = { displayName: 'Stbd fuel' };
    await create([...boat, update('self.tanks.fuel.0.name', 'Port tank')]);
    expect(views().slice(0, 2).map(t => t.name)).toEqual(['Port tank', 'Stbd fuel']);
  });

  it('shows percentage and volume against capacity in the user unit', async () => {
    await create(boat);
    const water = views().find(t => t.id === 'freshWater.0')!;
    expect(water.percentText).toBe('72');
    expect(water.volumeText).toBe(`${(288).toLocaleString()} / ${(400).toLocaleString()} L`);
    expect(views().find(t => t.id === 'fuel.1')!.volumeText).toBe('');
  });

  it('colours the bar by tank type and switches to the zone colour in a zone', async () => {
    await create(boat);
    const [fuel0, fuel1, water, black] = views();
    expect(water.shapeColor).toBe(theme.blue);
    expect(water.valueColor).toBe('var(--kip-contrast-color)');
    expect(fuel1.shapeColor).toBe(theme.yellow);
    expect(fuel0.shapeColor).toBe(theme.zoneAlert);
    expect(fuel0.valueColor).toBe(theme.zoneAlert);
    expect(black.shapeColor).toBe(theme.zoneWarn);
  });

  it('ignores zones when asked', async () => {
    options.ignoreZones = true;
    await create(boat);
    const fuel0 = views()[0];
    expect(fuel0.valueColor).toBe('var(--kip-contrast-color)');
    expect(fuel0.shapeColor).toBe(theme.yellow);
  });

  it('shows only the tracked tanks', async () => {
    options.tank.trackedDevices = [{ id: 'freshWater.0' }];
    await create(boat);
    expect(views().map(t => t.id)).toEqual(['freshWater.0']);
  });

  it('reports a path unused when its tank is outside the selection or its key is not read', async () => {
    options.tank.trackedDevices = [{ id: 'freshWater.0' }];
    await create([...boat, update('self.tanks.freshWater.0.temperature', 290)]);
    expect(streams.used.get('self.tanks.freshWater.0.currentLevel')).toBe(true);
    expect(streams.used.get('self.tanks.fuel.0.currentLevel')).toBe(false);
    expect(streams.used.get('self.tanks.freshWater.0.temperature')).toBe(false);
  });

  it('reports every tank path it reads as used when no tank is selected', async () => {
    await create(boat);
    expect(streams.used.get('self.tanks.fuel.0.currentLevel')).toBe(true);
    expect(streams.used.get('self.tanks.blackWater.0.currentLevel')).toBe(true);
  });

  it('applies the capacity but reports it unused: a rating, its staleness does not count', async () => {
    await create(boat);
    expect(views().find(t => t.id === 'fuel.0')!.volumeText).not.toBe('');
    expect(streams.used.get('self.tanks.fuel.0.capacity')).toBe(false);
  });

  it('shows a tank with volume and capacity but no level, at volume / capacity', async () => {
    await create([update('self.tanks.fuel.0.currentVolume', 0.1), update('self.tanks.fuel.0.capacity', 0.4)]);
    const [fuel] = views();
    expect(fuel.percentText).toBe('25');
    expect(fuel.fraction).toBe(0.25);
    expect(fuel.volumeText).toBe(`${(100).toLocaleString()} / ${(400).toLocaleString()} L`);
  });

  it('shows "--" and an empty bar when a tank has no reading (null), with no volume from the capacity', async () => {
    await create([update('self.tanks.fuel.0.currentLevel', null), update('self.tanks.fuel.0.capacity', 0.4)]);
    const [fuel] = views();
    expect([fuel.percentText, fuel.fraction, fuel.volumeText]).toEqual(['--', null, '']);
    expect(fuel.ariaLabel).toBe(`${fuel.name} no reading`);
  });

  it('renames a tank when its Signal K display name arrives after the values', async () => {
    await create(boat);
    expect(views()[1].name).toBe('Fuel 1');
    setMeta('self.tanks.fuel.1.currentLevel', { displayName: 'Stbd fuel' });
    expect(views()[1].name).toBe('Stbd fuel');
  });

  it('parses tank paths into type and instance', () => {
    expect(WidgetTanksComponent.parsePath('self.tanks.fuel.0.currentLevel')).toEqual({ id: 'fuel.0', type: 'fuel', instance: '0', key: 'currentLevel' });
    expect(WidgetTanksComponent.parsePath('self.tanks.fuel.0')).toBeNull();
  });

  it('keeps a stale level at its last good value; the tank shows one stale marker', async () => {
    await create(boat);
    live.next(FakeWidgetData.staleUpdate('self.tanks.freshWater.0.currentLevel', 0.7));
    fixture.detectChanges();
    const water = views().find(t => t.id === 'freshWater.0')!;
    expect(water.percentText).toBe('70');
    expect(water.levelStaleness?.stale).toBe(true);
    // Its volume is worked out from the level: as stale as the level.
    expect(water.volumeStaleness?.stale).toBe(true);
    expect(views().find(t => t.id === 'fuel.1')!.levelStaleness).toBeNull();

    const waterCol = fixture.nativeElement.querySelectorAll('.tank-col')[views().indexOf(water)];
    expect(waterCol.classList.contains('kip-stale-mark')).toBe(true);
    expect(waterCol.querySelector('.pct').classList.contains('kip-stale-mark')).toBe(false);
  });

  it('takes the staleness of the value it shows: the volume when the level has no reading', async () => {
    await create([...boat, update('self.tanks.fuel.1.currentLevel', null), update('self.tanks.fuel.1.capacity', 0.5), update('self.tanks.fuel.1.currentVolume', 0.2)]);
    live.next(FakeWidgetData.staleUpdate('self.tanks.fuel.1.currentVolume', 0.25));
    fixture.detectChanges();
    const fuel = views().find(t => t.id === 'fuel.1')!;
    expect(fuel.percentText).toBe('50');
    expect(fuel.levelStaleness?.stale).toBe(true);
    expect(fuel.volumeStaleness?.stale).toBe(true);
  });
});
