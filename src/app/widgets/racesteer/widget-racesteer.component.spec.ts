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
import { type RacesteerCorner, SvgRacesteerComponent } from './svg-racesteer/svg-racesteer.component';
import { WidgetRacesteerComponent } from './widget-racesteer.component';
import * as racesteer from './widget-racesteer.config';
import { DEFAULT_CONFIG } from './widget-racesteer.config';
import { resolvedConfig } from '../../core/widget/widget-paths';

const TRUE_WIND = 'self.environment.wind.angleTrueWater';
const DIRECTION = 'self.environment.wind.directionTrue';

describe('WidgetRacesteerComponent', () => {
  // Not setTimeout: jsdom draws its frames with it, and one that waits when the real timers come back stops
  // requestAnimationFrame for the test files that follow in the same window.
  beforeEach(() => vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] }));
  afterEach(() => vi.useRealTimers());

  /** The widget, the values sent to it, and what its dial is given. */
  const create = (config: WidgetConfig = {}, trueWindPath?: string) => {
    // The history takes every update of the true wind, which is a reading too.
    const trueWind = new Subject<IPathUpdateWithPath>();
    const data = new FakeWidgetData({ trueWindAngle: { live$: trueWind } });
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
        data.setReading(key, { value });
        if (key === 'trueWindAngle') trueWind.next(FakeWidgetData.pathUpdate(trueWindPath ?? TRUE_WIND, value));
        fixture.detectChanges();
      },
      goStale: (key: string, value: number) => {
        if (key === 'trueWindAngle') trueWind.next(FakeWidgetData.staleUpdate(TRUE_WIND, value));
        data.setReading(key, { value, staleness: { stale: true, since: new Date('2026-01-01T10:00:00Z'), lastValue: value } });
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
    const onDial = ['trueWindAngle', 'set', 'drift', 'targetAngle', 'targetAngleError', 'polarSpeedRatio', 'targetVMG', 'VMG'];
    const inputs = ['trueWindAngle', 'driftSet', 'driftFlow', 'targetAngle', 'targetAngleError', 'polarSpeedRatio', 'targetVMG', 'VMG'];
    onDial.forEach(key => send(key, 1));
    expect(inputs.map(dialInput)).toEqual(inputs.map(() => 1));

    onDial.forEach(key => goStale(key, 1));

    expect(inputs.map(dialInput)).toEqual(inputs.map(() => null));
  });

  it('counts the staleness of what its options show only', () => {
    const optional = ['appWindSpeed', 'boatSpeed', 'depthPath', 'drift', 'nextWaypointBearing', 'set', 'trueWindSpeed', 'vmgToWaypoint'];
    const { data, options } = create();
    const used = () => data.usedReadings().filter(key => optional.includes(key)).sort();
    expect(used()).toEqual(['boatSpeed', 'drift', 'nextWaypointBearing', 'set', 'trueWindSpeed', 'vmgToWaypoint']);

    const none = { readout: 'none' };
    options.update(config => ({ ...config, driftEnable: false, waypointEnable: false, corners: { topLeft: { readout: 'depthPath' }, topRight: none, bottomLeft: none, bottomRight: none } }));
    expect(used()).toEqual(['depthPath']);
    expect(data.usedReadings()).toContain('trueWindAngle');

    options.update(config => ({ ...config, corners: { topLeft: { readout: 'vmgToWaypoint' }, topRight: none, bottomLeft: none, bottomRight: none } }));
    expect(used()).toEqual(['nextWaypointBearing', 'vmgToWaypoint']);
  });

  describe('the corners', () => {
    const cornersOf = (dialInput: (name: string) => unknown) => dialInput('corners') as RacesteerCorner[];

    it('show what the options choose, in the corner they choose, and nothing in an empty one', () => {
      const { send, dialInput } = create({ corners: { topLeft: { readout: 'appWindSpeed' }, topRight: { readout: 'none' } } });
      send('appWindSpeed', 14);

      expect(cornersOf(dialInput).map(({ place, label }) => [place, label])).toEqual([['topLeft', 'AWS'], ['bottomLeft', 'Tack / Gybe'], ['bottomRight', 'WPT VMG']]);
      expect(cornersOf(dialInput)[0].reading.value).toBe(14);
    });

    it.each([
      { name: 'starboard tack', heading: 338, wind: 42, target: 42, next: 62, turn: 84 },
      { name: 'port tack', heading: 62, wind: -42, target: -42, next: 338, turn: 84 },
      { name: 'starboard tack, too low', heading: 318, wind: 62, target: 42, next: 62, turn: 104 },
      { name: 'starboard gybe', heading: 230, wind: 150, target: 150, next: 170, turn: 60 }
    ])('give the heading after the tack or the gybe, and the turn to it, on $name', ({ heading, wind, target, next, turn }) => {
      const { send, dialInput } = create();
      send('headingPath', heading);
      send('trueWindAngle', wind);
      send('targetAngle', target);

      const tack = cornersOf(dialInput).find(({ label }) => label === 'Tack / Gybe')!;
      expect([tack.reading.value, tack.detail?.reading.value]).toEqual([next, turn]);
    });

    it('give the same heading after the tack from a true wind given as a compass direction', () => {
      const { send, dialInput } = create({}, DIRECTION);
      send('headingPath', 338);
      send('trueWindAngle', 20);
      send('targetAngle', 42);

      expect(cornersOf(dialInput).find(({ label }) => label === 'Tack / Gybe')?.reading.value).toBe(62);
    });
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
    it('is the true wind on the compass card, within the sector duration', () => {
      const { send, sector } = create({ windSectorWindowSeconds: 5 });
      send('headingPath', 90);
      send('trueWindAngle', 30);
      vi.advanceTimersByTime(3000);
      send('trueWindAngle', 40);
      expect(sector()).toEqual([120, 130]);

      vi.advanceTimersByTime(3000);
      expect(sector()).toEqual([130, 130]);
    });

    it.each(['headingPath', 'trueWindAngle'])('is empty when the data of %s stops or is stale', key => {
      const { send, goStale, sector } = create();
      send('trueWindAngle', 30);
      expect(sector()).toEqual([undefined, undefined]);

      send('headingPath', 90);
      send('trueWindAngle', 30);
      expect(sector()).toEqual([120, 120]);

      goStale(key, 30);
      expect(sector()).toEqual([undefined, undefined]);

      send('headingPath', 90);
      send('trueWindAngle', 30);
      expect(sector()).toEqual([120, 120]);

      send(key, null);
      expect(sector()).toEqual([undefined, undefined]);
    });

    it('takes a true wind given as a compass direction as it is', () => {
      const { send, sector } = create({}, DIRECTION);
      send('headingPath', 90);
      send('trueWindAngle', 30);

      expect(sector()).toEqual([30, 30]);
    });

    it('follows a change of the sector duration in the options', () => {
      const { send, sector, options } = create({ windSectorWindowSeconds: 5 });
      send('headingPath', 90);
      options.update(config => ({ ...config, windSectorWindowSeconds: 30 }));
      TestBed.tick();

      send('trueWindAngle', 30);
      vi.advanceTimersByTime(20_000);
      send('trueWindAngle', 40);

      expect(sector()).toEqual([120, 130]);
    });
  });
});
