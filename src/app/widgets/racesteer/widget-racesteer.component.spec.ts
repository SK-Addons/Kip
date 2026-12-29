import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WidgetRuntimeDirective } from '../../widget-kit/runtime/widget-runtime.directive';
import { WidgetDataDirective } from '../../widget-kit/runtime/widget-data.directive';
import type { WidgetConfig } from '../../core/widget/widget-config';
import type { ITheme } from '../../core/theme/theme.service';
import type { IPathUpdateWithPath } from '../../core/data/data.service';
import { FakeWidgetData } from '../../../test-helpers/fake-widget-data';
import { SvgRacesteerComponent } from './svg-racesteer/svg-racesteer.component';
import { WidgetRacesteerComponent } from './widget-racesteer.component';
import * as racesteer from './widget-racesteer.config';
import { DEFAULT_CONFIG } from './widget-racesteer.config';
import { resolvedConfig } from '../../core/widget/widget-paths';

const APP_WIND = 'self.environment.wind.angleApparent';
const DIRECTION = 'self.environment.wind.directionTrue';

describe('WidgetRacesteerComponent', () => {
  // Not setTimeout: jsdom draws its frames with it, and one that waits when the real timers come back stops
  // requestAnimationFrame for the test files that follow in the same window.
  beforeEach(() => vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] }));
  afterEach(() => vi.useRealTimers());

  /** The widget, the values sent to it, and what its dial is given. */
  const create = (config: WidgetConfig = {}, trueWindPath?: string) => {
    // Its history takes every update of the apparent wind; the rest are readings.
    const appWind = new Subject<IPathUpdateWithPath>();
    const data = new FakeWidgetData({ appWindAngle: { live$: appWind } });
    const options = signal<WidgetConfig>(resolvedConfig(racesteer, {
      ...config, ...(trueWindPath && { paths: { trueWindAngle: { ...DEFAULT_CONFIG.paths.trueWindAngle, path: trueWindPath } } })
    }));
    TestBed.configureTestingModule({
      imports: [WidgetRacesteerComponent],
      providers: [
        { provide: WidgetRuntimeDirective, useValue: { options } },
        { provide: WidgetDataDirective, useValue: data }
      ]
    });
    const fixture = TestBed.createComponent(WidgetRacesteerComponent);
    fixture.componentRef.setInput('id', 'race');
    fixture.componentRef.setInput('type', 'widget-racesteer');
    fixture.componentRef.setInput('theme', { blue: 'blue', green: 'green' } as ITheme);
    fixture.detectChanges();
    const dial = fixture.debugElement.query(By.directive(SvgRacesteerComponent)).componentInstance as unknown as Record<string, () => unknown>;
    const dialInput = (name: string) => {
      fixture.detectChanges();
      return dial[name]();
    };
    return {
      data,
      options,
      dialInput,
      send: (key: string, value: number | null) => {
        if (key === 'appWindAngle') appWind.next(FakeWidgetData.pathUpdate(APP_WIND, value));
        else data.setReading(key, { value });
        fixture.detectChanges();
      },
      goStale: (key: string, value: number) => {
        if (key === 'appWindAngle') appWind.next(FakeWidgetData.staleUpdate(APP_WIND, value));
        else data.setReading(key, { value, staleness: { stale: true, since: new Date('2026-01-01T10:00:00Z'), lastValue: value } });
        fixture.detectChanges();
      },
      sector: () => [dialInput('trueWindMinHistoric'), dialInput('trueWindMaxHistoric')]
    };
  };

  it('gives the dial no value before the data arrives', () => {
    const { dialInput } = create();

    expect(['liveHeading', 'trueWindAngle', 'targetAngle', 'driftSet', 'driftFlow'].map(dialInput)).toEqual([null, null, null, null, null]);
  });

  it('gives the dial no value when the data stops, instead of 0', () => {
    const { send, dialInput } = create();
    send('headingPath', 130);
    send('trueWindAngle', 45);
    send('set', 180);
    send('drift', 0.5);
    expect(['liveHeading', 'trueWindAngle', 'driftSet', 'driftFlow'].map(dialInput)).toEqual([130, 45, 180, 0.5]);

    ['headingPath', 'trueWindAngle', 'set', 'drift'].forEach(key => send(key, null));

    expect(['liveHeading', 'trueWindAngle', 'driftSet', 'driftFlow'].map(dialInput)).toEqual([null, null, null, null]);
  });

  it('takes a stale value off the dial, as when its data stops', () => {
    const { send, goStale, dialInput } = create();
    const onDial = ['trueWindAngle', 'set', 'drift', 'targetAngle', 'optimalWindAngle', 'polarSpeedRatio', 'targetVMG', 'VMG'];
    const inputs = ['trueWindAngle', 'driftSet', 'driftFlow', 'targetAngle', 'optimalWindAngle', 'polarSpeedRatio', 'targetVMG', 'VMG'];
    onDial.forEach(key => send(key, 1));
    expect(inputs.map(dialInput)).toEqual(inputs.map(() => 1));

    onDial.forEach(key => goStale(key, 1));

    expect(inputs.map(dialInput)).toEqual(inputs.map(() => null));
  });

  it('counts the staleness of what its options show only', () => {
    const optional = ['boatSpeed', 'drift', 'nextWaypointBearing', 'set', 'tackTrue', 'trueWindSpeed', 'vmgToWaypoint'];
    const { data, options } = create();
    expect(data.usedReadings()).toEqual(expect.arrayContaining(optional));

    options.update(config => ({ ...config, speedEnable: false, driftEnable: false, waypointEnable: false, tackEnable: false, twsEnable: false }));
    expect(data.usedReadings().filter(key => optional.includes(key))).toEqual([]);
    expect(data.usedReadings()).toContain('trueWindAngle');
  });

  it('counts the staleness of the apparent wind only while it draws the wind sectors', () => {
    const { data, send, options } = create();
    send('appWindAngle', 30);
    expect(data.used.get(APP_WIND)).toBe(true);

    options.update(config => ({ ...config, windSectorEnable: false }));
    TestBed.tick();
    send('appWindAngle', 40);
    expect(data.used.get(APP_WIND)).toBe(false);
  });

  it('gives the marker angles to the degree, so that a smaller change does not move them', () => {
    const { send, dialInput } = create();
    send('trueWindAngle', 45.2);
    send('targetAngle', 50.4);
    send('set', 179.8);

    expect(['trueWindAngle', 'targetAngle', 'driftSet'].map(dialInput)).toEqual([45, 50, 180]);
  });

  it('keeps an angle to the bow as it is when the heading changes', () => {
    const { send, dialInput } = create();
    send('headingPath', 90);
    send('trueWindAngle', 45);

    send('headingPath', 130);

    expect(dialInput('trueWindAngle')).toBe(45);
  });

  it('takes the heading off a true wind given as a compass direction, and needs it', () => {
    const { send, dialInput } = create({}, DIRECTION);
    send('trueWindAngle', 135);
    expect(dialInput('trueWindAngle')).toBeNull();

    send('headingPath', 90);
    expect(dialInput('trueWindAngle')).toBe(45);

    send('headingPath', 130);
    expect(dialInput('trueWindAngle')).toBe(5);

    send('headingPath', null);
    expect(dialInput('trueWindAngle')).toBeNull();
  });

  describe('the wind history of the sectors', () => {
    it('is the apparent wind on the compass card, within the sector duration', () => {
      const { send, sector } = create({ windSectorWindowSeconds: 5 });
      send('headingPath', 90);
      send('appWindAngle', 30);
      vi.advanceTimersByTime(3000);
      send('appWindAngle', 40);
      expect(sector()).toEqual([120, 130]);

      vi.advanceTimersByTime(3000);
      expect(sector()).toEqual([130, 130]);
    });

    it.each(['headingPath', 'appWindAngle'])('is empty when the data of %s stops or is stale', key => {
      const { send, goStale, sector } = create();
      send('appWindAngle', 30);
      expect(sector()).toEqual([undefined, undefined]);

      send('headingPath', 90);
      send('appWindAngle', 30);
      expect(sector()).toEqual([120, 120]);

      goStale(key, 30);
      expect(sector()).toEqual([undefined, undefined]);

      send('headingPath', 90);
      send('appWindAngle', 30);
      expect(sector()).toEqual([120, 120]);

      send(key, null);
      expect(sector()).toEqual([undefined, undefined]);
    });

    it('follows a change of the sector duration in the options', () => {
      const { send, sector, options } = create({ windSectorWindowSeconds: 5 });
      send('headingPath', 90);
      options.update(config => ({ ...config, windSectorWindowSeconds: 30 }));
      TestBed.tick();

      send('appWindAngle', 30);
      vi.advanceTimersByTime(20_000);
      send('appWindAngle', 40);

      expect(sector()).toEqual([120, 130]);
    });
  });
});
