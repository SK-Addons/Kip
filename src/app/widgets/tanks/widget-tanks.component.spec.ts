import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { Subject } from 'rxjs';
import { WidgetTanksComponent } from './widget-tanks.component';
import { PATHS } from './widget-tanks.config';
import type { IPathUpdateWithPath } from '../../core/data/data.service';
import { WidgetDataDirective } from '../../widget-kit/runtime/widget-data.directive';
import { FakeWidgetData } from '../../../test-helpers/fake-widget-data';
import { WidgetRuntimeDirective } from '../../widget-kit/runtime/widget-runtime.directive';
import { UnitsService } from '../../core/data/units.service';
import { States } from '../../core/interfaces/signalk-interfaces';
import { formatNumber } from '../../widget-kit/text/number-format.util';

describe('WidgetTanksComponent', () => {
  let fixture: ComponentFixture<WidgetTanksComponent>;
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
  let volumeUnit = 'liter';
  const units = {
    convertToUnit: (unit: string, v: number) => unit === 'liter' ? v * 1000 : unit === 'gallon' ? v * 264.172 : unit === 'percent' ? v * 100 : v,
    getDefaults: () => ({ Volume: volumeUnit }),
    getSymbol: (unit: string) => ({ celsius: '°C', percent: '%', Hours: 'h', liter: 'L', gallon: 'gal' } as Record<string, string>)[unit] ?? unit,
  };
  const { pathUpdate: update, staleUpdate } = FakeWidgetData;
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
    fixture.componentRef.setInput('id', 'w-tanks');
    fixture.componentRef.setInput('type', 'widget-tanks');
    fixture.componentRef.setInput('theme', {});
    fixture.detectChanges();
  };
  const host = () => fixture.nativeElement as HTMLElement;
  const push = (...updates: IPathUpdateWithPath[]) => {
    updates.forEach(item => live.next(item));
    fixture.detectChanges();
  };
  /** The tanks as shown, in order. */
  const tanks = () => [...host().querySelectorAll<HTMLElement>('.tank-col, .tank-row')].map(element => {
    const bar = element.querySelector<HTMLElement>('i')!;
    return {
      name: element.querySelector('.name')!.textContent,
      percent: element.querySelector('.pct')!.textContent?.trim(),
      volume: element.querySelector('.volume')!.textContent,
      label: element.getAttribute('aria-label'),
      fill: bar.style.height || bar.style.width,
      barColor: bar.style.background,
      percentColor: element.querySelector<HTMLElement>('.pct')!.style.color,
      masked: [element, ...element.querySelectorAll('*')].filter(part => part.classList.contains('kip-stale-mask')).map(part => part.className.split(' ').find(name => !name.startsWith('kip-')))
    };
  });
  const tank = (name: string) => tanks().find(shown => shown.name === name)!;
  const liters = (current: number, capacity: number) => `${formatNumber(current, 0)} / ${formatNumber(capacity, 0)} L`;

  beforeEach(() => {
    TestBed.resetTestingModule();
    volumeUnit = 'liter';
    options.tankLayout = 'columns';
    options.ignoreZones = false;
    options.tank.trackedDevices = [];
    for (const k of Object.keys(meta)) delete meta[k];
  });

  it('finds the tanks, in the order fuel, water, grey, black, and numbers a type only when it has several', async () => {
    await create(boat);
    expect(PATHS).toMatchObject({ devices: { path: 'self.tanks.*' } });
    expect(streams.observed).toEqual(['devices']);
    expect(tanks().map(shown => shown.name)).toEqual(['Fuel 0', 'Fuel 1', 'Water', 'Black']);
  });

  it('puts a type it does not know last, under its own name', async () => {
    await create([update('self.tanks.beer.0.currentLevel', 0.5), ...boat]);
    expect(tanks().at(-1)).toMatchObject({ name: 'beer', barColor: 'var(--kip-contrast-color)' });
  });

  it('takes the display name of Signal K, then the published name, whenever they come', async () => {
    await create([...boat, update('self.tanks.fuel.0.name', 'Port tank')]);
    expect(tanks().slice(0, 2).map(shown => shown.name)).toEqual(['Port tank', 'Fuel 1']);
    setMeta('self.tanks.fuel.1.currentLevel', { displayName: 'Stbd fuel' });
    setMeta('self.tanks.fuel.0.currentLevel', { displayName: 'Main' });
    fixture.detectChanges();
    expect(tanks().slice(0, 2).map(shown => shown.name)).toEqual(['Main', 'Stbd fuel']);
  });

  it.each(['columns', 'rows'])('shows the percentage, and the volume against the capacity (%s)', async layout => {
    options.tankLayout = layout;
    await create(boat);
    expect(tank('Water')).toMatchObject({ percent: '72%', fill: '72%', label: 'Water 72 percent', volume: liters(288, 400) });
    expect(tank('Fuel 1').volume).toBe('');
  });

  it('gives volumes in gallons when the user chose them, else in litres', async () => {
    volumeUnit = 'gallon';
    await create(boat);
    expect(tank('Water').volume).toBe(`${formatNumber(76, 0)} / ${formatNumber(106, 0)} gal`);
  });

  it('colours the bar by type, and the bar and percentage by zone', async () => {
    await create(boat);
    expect(tank('Water')).toMatchObject({ barColor: 'var(--kip-blue-color)', percentColor: '' });
    expect(tank('Fuel 0')).toMatchObject({ barColor: 'var(--kip-zone-alert-color)', percentColor: 'var(--kip-zone-alert-color)' });
  });

  it('ignores zones when asked', async () => {
    options.ignoreZones = true;
    await create(boat);
    expect(tank('Fuel 0')).toMatchObject({ barColor: 'var(--kip-yellow-color)', percentColor: '' });
  });

  it('shows the selected tanks only, and counts for the staleness only what they measure', async () => {
    options.tank.trackedDevices = [{ id: 'freshWater.0' }];
    await create([...boat, update('self.tanks.freshWater.0.temperature', 290)]);
    expect(tanks().map(shown => shown.name)).toEqual(['Water']);
    const counted = [...streams.used].filter(([, used]) => used).map(([path]) => path);
    expect(counted).toEqual(['self.tanks.freshWater.0.currentLevel']);
  });

  it('works out the level from the volume and the capacity', async () => {
    await create([update('self.tanks.fuel.0.currentVolume', 0.1), update('self.tanks.fuel.0.capacity', 0.4)]);
    expect(tank('Fuel')).toMatchObject({ percent: '25%', fill: '25%', volume: liters(100, 400) });
  });

  it('does not show a tank without a level, nor a volume and a capacity', async () => {
    await create([update('self.tanks.fuel.0.capacity', 0.4), update('self.tanks.fuel.1.currentVolume', 0.1)]);
    expect(tanks()).toEqual([]);
    expect(host().querySelector('.elec-empty')).not.toBeNull();
  });

  it('keeps the level within the tank', async () => {
    await create([update('self.tanks.fuel.0.currentLevel', 1.04), update('self.tanks.fuel.0.capacity', 0.4)]);
    expect(tank('Fuel')).toMatchObject({ percent: '100%', fill: '100%', volume: liters(400, 400) });
  });

  it('shows "--", an empty bar and no volume for a tank with no reading now', async () => {
    await create([update('self.tanks.fuel.0.currentLevel', null), update('self.tanks.fuel.0.capacity', 0.4)]);
    expect(tank('Fuel')).toMatchObject({ percent: '--%', fill: '0%', volume: '', label: 'Fuel no reading' });
  });

  it('keeps a stale level under one mask on the tank, with the volume worked out from it', async () => {
    await create(boat);
    push(staleUpdate('self.tanks.freshWater.0.currentLevel', 0.7));
    expect(tank('Water')).toMatchObject({ percent: '70%', volume: liters(280, 400), masked: ['tank-col'] });
    expect(tank('Fuel 0').masked).toEqual([]);
  });

  it('masks the level alone while the volume is live, unless the level can be worked out from it', async () => {
    await create([update('self.tanks.fuel.0.currentLevel', 0.5), update('self.tanks.fuel.0.currentVolume', 0.1)]);
    push(staleUpdate('self.tanks.fuel.0.currentLevel', 0.5));
    expect(tank('Fuel')).toMatchObject({ percent: '50%', masked: ['column', 'pct'] });
    push(update('self.tanks.fuel.0.capacity', 0.4));
    expect(tank('Fuel')).toMatchObject({ percent: '25%', masked: [] });
  });

  it('takes a capacity as good as ever: stale, it masks nothing', async () => {
    await create(boat);
    push(staleUpdate('self.tanks.freshWater.0.capacity', 0.4));
    expect(tank('Water')).toMatchObject({ volume: liters(288, 400), masked: [] });
  });
});
