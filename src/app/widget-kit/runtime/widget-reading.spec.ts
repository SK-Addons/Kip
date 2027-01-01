import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BehaviorSubject, Observable } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataService, FRESH_STALENESS, IPathUpdate } from '../../core/data/data.service';
import { UnitsService } from '../../core/data/units.service';
import { ISkMetadata, States } from '../../core/interfaces/signalk-interfaces';
import type { WidgetConfig } from '../../core/widget/widget-config';
import { WidgetDataDirective } from './widget-data.directive';
import { combine, firstLive, liveValue, NO_READING, type Reading } from './widget-reading';

/** As DataService: a path delivers its current value at once. */
class FakeDataService {
  public readonly paths = new Map<string, BehaviorSubject<IPathUpdate>>();
  public readonly released: string[] = [];

  public subscribePath(path: string): Observable<IPathUpdate> {
    return this.path(path);
  }

  public unsubscribePath(path: string): void {
    this.released.push(path);
  }

  public path(path: string): BehaviorSubject<IPathUpdate> {
    let subject = this.paths.get(path);
    if (!subject) this.paths.set(path, subject = new BehaviorSubject(update(null)));
    return subject;
  }
}

const unitsMock = {
  convertToUnit: (unit: string, value: number) => unit === 'l/nm' ? (value > 0 ? 1 / value : null) : unit === 'text' ? `0:0${value}` : value * (unit === 'x100' ? 100 : 10),
  getSymbol: (unit: string | null) => unit ?? ''
};

function update(value: unknown, more: Partial<IPathUpdate> = {}): IPathUpdate {
  return { data: { value, timestamp: new Date() }, state: States.Normal, staleness: FRESH_STALENESS, meta: null, ...more };
}

function stale(lastValue: unknown): IPathUpdate {
  return update(null, { staleness: { stale: true, since: new Date(), lastValue } });
}

function config(path: string | null, more: { unit?: string; type?: string; ignoreZones?: boolean } = {}): WidgetConfig {
  return {
    ignoreZones: more.ignoreZones ?? false,
    paths: {
      speed: { description: 'Speed', path, source: 'default', pathType: more.type ?? 'number', sampleTime: 1000, convertUnitTo: more.unit ?? 'x10' }
    }
  } as unknown as WidgetConfig;
}

describe('WidgetDataDirective reading()', () => {
  let data: WidgetDataDirective;
  let service: FakeDataService;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      providers: [
        WidgetDataDirective,
        { provide: DataService, useClass: FakeDataService },
        { provide: UnitsService, useValue: unitsMock }
      ]
    });
    data = TestBed.inject(WidgetDataDirective);
    service = TestBed.inject(DataService) as unknown as FakeDataService;
  });

  afterEach(() => vi.useRealTimers());

  /** The path's next value, once the sample delivers it. */
  const push = (path: string, next: IPathUpdate) => {
    service.path(path).next(next);
    vi.advanceTimersByTime(1000);
  };

  it('gives the value in the unit of the path, with its symbol and zone state', () => {
    service.path('self.a').next(update(2, { state: States.Warn }));
    data.applyDataConfigDiff(config('self.a'));
    const speed = data.reading('speed');
    expect(speed()).toMatchObject({ value: 20, received: true, unit: 'x10', state: States.Warn });
    push('self.a', update(3));
    expect(speed()).toMatchObject({ value: 30, state: States.Normal });
    expect(data.reading('speed')).toBe(speed);
  });

  it('keeps the last good value, converted, while stale, and counts for the widget\'s staleness', () => {
    service.path('self.a').next(update(2));
    data.applyDataConfigDiff(config('self.a'));
    const speed = data.reading('speed');
    push('self.a', stale(2));
    expect(speed().value).toBe(20);
    expect(speed().staleness.stale).toBe(true);
    expect(data.staleness().level).toBe('all');
    push('self.a', update(4));
    expect(speed()).toMatchObject({ value: 40, staleness: { stale: false } });
    expect(data.staleness().level).toBe('none');
  });

  it('gives the name and scale of Signal K, the scale in the unit of the path', () => {
    const meta = (more: Partial<ISkMetadata>) => ({ meta: more as ISkMetadata });
    service.path('self.a').next(update(2, meta({ displayName: ' Log ', displayScale: { lower: 1, upper: 5, type: 'linear' } })));
    data.applyDataConfigDiff(config('self.a'));
    const speed = data.reading('speed');
    expect(speed()).toMatchObject({ displayName: 'Log', range: { min: 10, max: 50 } });
    push('self.a', update(3, meta({ displayScale: { upper: 5, type: 'linear' } })));
    expect(speed()).toMatchObject({ displayName: '', range: { min: 0, max: 50 } });
    push('self.a', update(3, meta({ displayScale: { lower: 5, upper: 5, type: 'linear' } })));
    expect(speed().range).toBeNull();
    push('self.a', update(3));
    expect(speed()).toMatchObject({ displayName: '', range: null });
  });

  it('tells a path with no value from one that delivered nothing', () => {
    data.applyDataConfigDiff(config(null));
    const speed = data.reading('speed');
    expect(speed()).toMatchObject({ value: null, received: false });
    data.applyDataConfigDiff(config('self.a'));
    expect(speed()).toMatchObject({ value: null, received: true });
  });

  it('follows a path cleared, then chosen again, then changed', () => {
    service.path('self.a').next(update(1));
    service.path('self.b').next(update(5));
    data.applyDataConfigDiff(config('self.a'));
    const speed = data.reading('speed');
    data.applyDataConfigDiff(config(''));
    expect(speed().received).toBe(false);
    data.applyDataConfigDiff(config('self.a'));
    expect(speed().value).toBe(10);
    data.applyDataConfigDiff(config('self.b'));
    expect(speed().value).toBe(50);
    data.applyDataConfigDiff(config('self.b', { unit: 'x100' }));
    expect(speed()).toMatchObject({ value: 500, unit: 'x100' });
    expect(service.released).toEqual(['self.a', 'self.a']);
  });

  it('follows a path that a config without paths did not have, before or after', () => {
    const speed = data.reading('speed');
    service.path('self.a').next(update(1));
    data.applyDataConfigDiff(config('self.a'));
    expect(speed().value).toBe(10);
    data.applyDataConfigDiff({});
    expect(speed().received).toBe(false);
    data.applyDataConfigDiff(config('self.a'));
    expect(speed().value).toBe(10);
  });

  it('has no value for what is not a number once converted', () => {
    data.applyDataConfigDiff(config('self.speed'));
    const reading = data.reading('speed');
    push('self.speed', update('n/a'));
    expect(reading()).toMatchObject({ value: null, received: true });
  });

  it('gives the zones in the unit of the path, the same array from one value to the next', () => {
    const meta = { zones: [{ state: States.Alarm, lower: 3 }, { state: States.Warn, lower: 2, upper: 3 }] } as unknown as ISkMetadata;
    service.path('self.a').next(update(1, { meta }));
    data.applyDataConfigDiff(config('self.a'));
    const speed = data.reading('speed');
    const zones = speed().zones;
    expect(zones).toEqual([{ state: States.Alarm, lower: 30 }, { state: States.Warn, lower: 20, upper: 30 }]);
    push('self.a', update(2, { meta }));
    expect(speed().value).toBe(20);
    expect(speed().zones).toBe(zones);
  });

  it('exchanges the ends of the zones and of the scale for a consumption: an alarm on a low economy is on a high consumption', () => {
    const meta = {
      zones: [{ state: States.Alarm, upper: 1 }, { state: States.Warn, lower: 1, upper: 2 }], displayScale: { lower: 0.5, upper: 4, type: 'linear' }
    } as unknown as ISkMetadata;
    service.path('self.a').next(update(2, { meta }));
    data.applyDataConfigDiff(config('self.a', { unit: 'l/nm' }));

    expect(data.reading('speed')()).toMatchObject({
      value: 0.5, zones: [{ state: States.Alarm, lower: 1 }, { state: States.Warn, lower: 0.5, upper: 1 }], range: { min: 0.25, max: 2 }
    });
  });

  it('has no zones nor zone state while the widget ignores zones', () => {
    const meta = { zones: [{ state: States.Alarm, lower: 3 }] } as unknown as ISkMetadata;
    service.path('self.a').next(update(4, { state: States.Alarm, meta }));
    data.applyDataConfigDiff(config('self.a', { ignoreZones: true }));
    const speed = data.reading('speed');
    expect(speed()).toMatchObject({ value: 40, state: null, zones: [] });
    data.applyDataConfigDiff(config('self.a'));
    expect(speed().state).toBe(States.Alarm);
    expect(speed().zones).toHaveLength(1);
  });

  it('converts numbers only', () => {
    service.path('self.a').next(update('sailing'));
    data.applyDataConfigDiff(config('self.a', { type: 'string' }));
    expect(data.reading<string>('speed')()).toMatchObject({ value: 'sailing', unit: '' });
  });

  it.each(['reading first', 'observe first'])('reads and observes one path at once (%s)', order => {
    service.path('self.a').next(update(1));
    data.applyDataConfigDiff(config('self.a'));
    const seen: unknown[] = [];
    const observe = () => data.observe('speed', u => { seen.push(u.data.value); return false; });
    if (order === 'observe first') observe();
    const speed = data.reading('speed');
    if (order === 'reading first') observe();
    expect(speed().value).toBe(10);
    push('self.a', stale(1));
    expect(speed().staleness.stale).toBe(true);
    expect(seen[0]).toBe(10);
    expect(seen.at(-1)).toBeNull();
    // The callback does not use the path, but the reading does.
    expect(data.staleness().level).toBe('all');
  });

  it('counts a path already stale and observed, though its callback does not use it', () => {
    service.path('self.a').next(stale(1));
    data.applyDataConfigDiff(config('self.a'));
    data.observe('speed', () => false);
    expect(data.staleness().level).toBe('none');
    data.reading('speed');
    expect(data.staleness().level).toBe('all');
  });

  it('counts a path for the staleness only while the widget shows it', () => {
    service.path('self.a').next(stale(2));
    data.applyDataConfigDiff(config('self.a'));
    const shown = signal(false);
    const speed = data.reading('speed', shown);
    TestBed.tick();
    expect(speed().value).toBe(20);
    expect(data.staleness().level).toBe('none');
    push('self.a', stale(3));
    expect(data.staleness().level).toBe('none');

    shown.set(true);
    TestBed.tick();
    expect(data.staleness().level).toBe('all');

    shown.set(false);
    TestBed.tick();
    expect(data.staleness().level).toBe('none');
  });

  it('counts a path it does not show while its callback uses it', () => {
    service.path('self.a').next(stale(2));
    data.applyDataConfigDiff(config('self.a'));
    data.observe('speed', () => undefined);
    data.reading('speed', () => false);
    TestBed.tick();
    push('self.a', stale(3));
    expect(data.staleness().level).toBe('all');
  });

  it('gives the text of a unit that is one, and no zones', () => {
    const meta = { zones: [{ state: States.Alarm, lower: 3 }] } as unknown as ISkMetadata;
    service.path('self.a').next(update(3, { meta }));
    data.applyDataConfigDiff(config('self.a', { unit: 'text' }));
    expect(data.reading('speed')()).toMatchObject({ value: '0:03', zones: [] });
  });

  it('stops with the directive', () => {
    data.applyDataConfigDiff(config('self.a'));
    const speed = data.reading('speed');
    data.ngOnDestroy();
    push('self.a', update(9));
    expect(speed().received).toBe(false);
    expect(service.released).toEqual(['self.a']);
  });
});

const reading = (value: number | null, more: Partial<Reading<number>> = {}): Reading<number> => ({ ...NO_READING, received: true, value, state: States.Normal, ...more });

describe('combine', () => {
  const power = (volts: Reading<number>, amps: Reading<number>) => combine([volts, amps], (v, a) => v * a, 'W');

  it('works out a value in its own unit, and none while a reading has none', () => {
    expect(power(reading(12), reading(3))).toMatchObject({ value: 36, unit: 'W', received: true, state: null });
    expect(power(reading(12), reading(null)).value).toBeNull();
    expect(power(NO_READING, NO_READING).received).toBe(false);
  });

  it('is as severe and as stale as the worst of its readings', () => {
    const staleness = { stale: true, since: new Date(), lastValue: 3 };
    const result = power(reading(12, { state: States.Warn }), reading(3, { state: States.Alarm, staleness }));
    expect(result.state).toBe(States.Alarm);
    expect(result.staleness).toBe(staleness);
  });
});

describe('liveValue', () => {
  it('is the value while live, null once stale', () => {
    const live: Reading<number> = { ...NO_READING, received: true, value: 0 };

    expect(liveValue(live)).toBe(0);
    expect(liveValue({ ...live, staleness: { stale: true, since: new Date(), lastValue: 0 } })).toBeNull();
    expect(liveValue(NO_READING)).toBeNull();
  });
});

describe('firstLive', () => {
  const stale = (value: number) => reading(value, { staleness: { stale: true, since: new Date(), lastValue: value } });

  it('takes the first live value, else the first stale one', () => {
    expect(firstLive(reading(1), reading(2)).value).toBe(1);
    expect(firstLive(stale(1), reading(2)).value).toBe(2);
    expect(firstLive(reading(null), stale(2)).value).toBe(2);
    expect(firstLive(stale(1), stale(2)).value).toBe(1);
    const first = reading(null);
    expect(firstLive(first, NO_READING)).toBe(first);
  });
});
