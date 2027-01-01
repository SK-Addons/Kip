import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { WidgetRuntimeDirective } from '../../widget-kit/runtime/widget-runtime.directive';
import { WidgetDataDirective } from '../../widget-kit/runtime/widget-data.directive';
import { States } from '../../core/interfaces/signalk-interfaces';
import type { WidgetConfig } from '../../core/widget/widget-config';
import { formatNumber } from '../../widget-kit/text/number-format.util';
import type { ITheme } from '../../core/theme/theme.service';
import { FakeWidgetData } from '../../../test-helpers/fake-widget-data';
import { SvgWindsteerComponent } from './svg-windsteer/svg-windsteer.component';
import { trueWindToBow, WidgetWindComponent } from './widget-windsteer.component';
import { DEFAULT_CONFIG } from './widget-windsteer.config';

const ANGLE = 'self.environment.wind.angleTrueWater';
const DIRECTION = 'self.environment.wind.directionTrue';

describe('trueWindToBow (#1066, #1063)', () => {
  it.each([ANGLE, 'self.environment.wind.angleTrueGround', 'self.performance.beatAngle'])(
    'keeps an angle to the bow as it is, whatever the heading: %s', path => {
      expect(trueWindToBow(path, 45, 90)).toBe(45);
      expect(trueWindToBow(path, 45, 130)).toBe(45);
    });

  it.each([DIRECTION, 'self.environment.wind.directionMagnetic'])('takes the heading off a compass direction: %s', path => {
    expect(trueWindToBow(path, 135, 90)).toBe(45);
    expect(trueWindToBow(path, 10, 350)).toBe(20);
    expect(trueWindToBow(path, 350, 10)).toBe(340);
  });
});

describe('WidgetWindComponent', () => {
  /** The widget with a true wind path, the values sent to it, and what its dial is given. */
  const create = (trueWindPath: string, config: WidgetConfig) => {
    const data = new FakeWidgetData({});
    const { trueWindAngle, ...paths } = DEFAULT_CONFIG.paths;
    const options = signal<WidgetConfig>({
      ...DEFAULT_CONFIG, ...config, paths: { ...paths, trueWindAngle: { ...trueWindAngle, path: trueWindPath } }
    });
    TestBed.configureTestingModule({
      imports: [WidgetWindComponent],
      providers: [
        { provide: WidgetRuntimeDirective, useValue: { options } },
        { provide: WidgetDataDirective, useValue: data }
      ]
    });
    const fixture = TestBed.createComponent(WidgetWindComponent);
    fixture.componentRef.setInput('id', 'wind');
    fixture.componentRef.setInput('type', 'widget-wind-steer');
    fixture.componentRef.setInput('theme', {} as ITheme);
    fixture.detectChanges();
    const dial = fixture.debugElement.query(By.directive(SvgWindsteerComponent)).componentInstance as unknown as Record<string, () => number | boolean | null | undefined>;
    return {
      data,
      options,
      element: fixture.nativeElement as HTMLElement,
      send: (key: string, value: number | null) => {
        data.setReading(key, { value });
        fixture.detectChanges();
      },
      goStale: (key: string, value: number) => {
        data.setReading(key, { value, staleness: { stale: true, since: new Date('2026-01-01T10:00:00Z'), lastValue: value } });
        fixture.detectChanges();
      },
      dialInput: (name: string) => {
        fixture.detectChanges();
        return dial[name]();
      }
    };
  };

  it.each([
    { name: 'an angle to the bow', path: ANGLE, received: [45, 5], compassModeEnabled: true },
    { name: 'a compass direction', path: DIRECTION, received: [135, 135], compassModeEnabled: true },
    { name: 'a compass direction, compass mode off', path: DIRECTION, received: [135, 135], compassModeEnabled: false }
  ])('keeps the true wind marker right when the boat turns in a steady wind: $name', ({ path, received, compassModeEnabled }) => {
    const { send, dialInput } = create(path, { windSectorEnable: false, compassModeEnabled });

    send('headingPath', 90);
    send('trueWindAngle', received[0]);
    expect(dialInput('trueWindAngle')).toBe(45);

    send('headingPath', 130);
    send('trueWindAngle', received[1]);
    expect(dialInput('trueWindAngle')).toBe(5);
  });

  it.each([{ name: 'an angle to the bow', path: ANGLE, shown: true }, { name: 'a compass direction', path: DIRECTION, shown: false }])(
    'without heading data, shows the true wind marker only for an angle to the bow: $name', ({ path, shown }) => {
      const { send, dialInput } = create(path, { windSectorEnable: false });
      send('trueWindAngle', 45);
      expect(dialInput('trueWindVisible')).toBe(shown);

      send('headingPath', 90);
      expect(dialInput('trueWindVisible')).toBe(true);

      send('headingPath', null);
      expect(dialInput('trueWindVisible')).toBe(shown);
    });

  it('takes a stale value off the dial, and keeps it in a corner, under its mask', () => {
    const { send, goStale, dialInput, element } = create(ANGLE, { windSectorEnable: true });
    const onDial = { headingPath: 'compassHeading', appWindAngle: 'appWindAngle', trueWindAngle: 'trueWindAngle', courseOverGround: 'courseOverGroundAngle',
      nextWaypointBearing: 'waypointAngle', set: 'driftSet', drift: 'driftFlow' };
    const corners = { appWindSpeed: '.topLeft', trueWindSpeed: '.topRight', speedPath: '.bottomLeft', depthPath: '.bottomRight' };
    Object.keys({ ...onDial, ...corners }).forEach(key => send(key, 7));
    expect(Object.values(onDial).map(dialInput)).toEqual([7, 7, 7, 7, 7, 7, 7]);
    expect(element.querySelector('.kip-stale-mask')).toBeNull();

    Object.keys({ ...onDial, ...corners }).forEach(key => goStale(key, 7));

    expect(Object.values(onDial).map(dialInput)).toEqual([null, null, null, null, null, null, null]);
    expect(dialInput('trueWindMinHistoric')).toBeUndefined();
    for (const corner of Object.values(corners)) {
      expect(element.querySelector(`${corner}.kip-stale-mask .value`)?.textContent?.trim()).toBe(formatNumber(7, 1));
    }
  });

  it('shows in each corner the reading chosen for it, in the colour of its marker and of its zone', () => {
    const { data, options, element, dialInput } = create(ANGLE, {
      corners: {
        topLeft: { readout: 'depthPath', ignoreZones: false }, topRight: { readout: 'none', ignoreZones: false },
        bottomLeft: { readout: 'speedOverGround', ignoreZones: true }, bottomRight: { readout: 'vmg', ignoreZones: false }
      }
    });
    ['depthPath', 'speedOverGround', 'appWindSpeed', 'trueWindSpeed', 'speedPath'].forEach(key => data.setReading(key, { value: 7, state: States.Alarm }));
    const shown = () => {
      dialInput('corners');
      return [...element.querySelectorAll<HTMLElement>('corner-readout')].map(corner => {
        const label = corner.querySelector<HTMLElement>('.label')!;
        return [corner.className.match(/(top|bottom)(Left|Right)/)?.[0], label.textContent, label.style.color, corner.querySelector<HTMLElement>('.value')!.style.color];
      });
    };
    const alarm = 'var(--kip-zone-alarm-color)';
    // VMG sent nothing yet.
    expect(shown()).toEqual([
      ['topLeft', 'DPT', 'var(--kip-blue-dim-color)', alarm],
      ['bottomLeft', 'SOG', 'var(--kip-pink-dim-color)', '']
    ]);

    data.setReading('vmg', { value: 4 });
    options.update(config => ({ ...config, corners: { ...(config['corners'] as object), topLeft: { readout: 'appWindSpeed', ignoreZones: true } } }));
    expect(shown()).toEqual([
      ['topLeft', 'AWS', 'var(--kip-orange-dim-color)', ''],
      ['bottomLeft', 'SOG', 'var(--kip-pink-dim-color)', ''],
      ['bottomRight', 'VMG', 'var(--kip-contrast-dim-color)', '']
    ]);
  });

  it('counts the staleness of what its options show only', () => {
    const { data, options } = create(ANGLE, {
      compassModeEnabled: false,
      corners: { ...DEFAULT_CONFIG.corners, topRight: { readout: 'none', ignoreZones: false }, bottomRight: { readout: 'none', ignoreZones: false } }
    });
    expect(data.usedReadings().sort()).toEqual(['appWindAngle', 'appWindSpeed', 'headingPath', 'speedPath', 'trueWindAngle']);

    options.update(config => ({ ...config, compassModeEnabled: true, twaEnable: false }));
    expect(data.usedReadings().sort()).toEqual(
      ['appWindAngle', 'appWindSpeed', 'courseOverGround', 'drift', 'headingPath', 'nextWaypointBearing', 'set', 'speedPath']);
  });

  it('gives the dial angles to the degree, 0 to 359', () => {
    const { send, dialInput } = create(ANGLE, {});
    send('headingPath', 359.6);
    send('appWindAngle', -30.2);

    expect([dialInput('compassHeading'), dialInput('appWindAngle')]).toEqual([0, 330]);
  });

  describe('the wind history of the sectors', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    const createWithSectors = () => {
      const widget = create(ANGLE, { windSectorEnable: true, windSectorWindowSeconds: 5 });
      const range = () => [widget.dialInput('trueWindMinHistoric'), widget.dialInput('trueWindMaxHistoric')];
      return { ...widget, range };
    };

    it('covers the steady wind before a shift, then only the new wind once the shift is too old', () => {
      const { send, range } = createWithSectors();
      send('appWindAngle', 30);
      vi.advanceTimersByTime(20_000);
      expect(range()).toEqual([30, 30]);

      send('appWindAngle', 40);
      expect(range()).toEqual([30, 40]);
      vi.advanceTimersByTime(4000);
      expect(range()).toEqual([30, 40]);

      vi.advanceTimersByTime(3000);
      expect(range()).toEqual([40, 40]);
    });

    it('is empty when the wind data stops, and starts again without the old wind', () => {
      const { send, range } = createWithSectors();
      send('appWindAngle', 30);
      send('appWindAngle', 40);

      send('appWindAngle', null);
      expect(range()).toEqual([undefined, undefined]);

      send('appWindAngle', 100);
      expect(range()).toEqual([100, 100]);
    });

    it('starts from the present wind when the options change', () => {
      const { send, range, options } = createWithSectors();
      send('appWindAngle', 30);

      options.update(config => ({ ...config, windSectorWindowSeconds: 10 }));

      expect(range()).toEqual([30, 30]);
    });
  });
});
