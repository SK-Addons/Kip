import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { WidgetRuntimeDirective } from '../../core/widget/widget-runtime.directive';
import { WidgetDataDirective } from '../../core/widget/widget-data.directive';
import type { IWidgetPath } from '../../core/interfaces/widgets-interface';
import type { WidgetConfig } from '../../core/widget/widget-config';
import type { ITheme } from '../../core/theme/theme.service';
import type { IPathUpdate } from '../../core/data/data.service';
import { UnitsService } from '../../core/data/units.service';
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
    const callbacks: Record<string, (update: IPathUpdate) => void> = {};
    const { trueWindAngle, ...paths } = DEFAULT_CONFIG.paths as Record<string, IWidgetPath>;
    const options = signal<WidgetConfig>({
      ...DEFAULT_CONFIG, ...config, paths: { ...paths, trueWindAngle: { ...trueWindAngle, path: trueWindPath } }
    });
    TestBed.configureTestingModule({
      imports: [WidgetWindComponent],
      providers: [
        { provide: WidgetRuntimeDirective, useValue: { options } },
        { provide: WidgetDataDirective, useValue: { observe: (key: string, next: (update: IPathUpdate) => void) => { callbacks[key] = next; } } },
        { provide: UnitsService, useValue: { getSymbol: () => '' } }
      ]
    });
    const fixture = TestBed.createComponent(WidgetWindComponent);
    fixture.componentRef.setInput('id', 'wind');
    fixture.componentRef.setInput('type', 'widget-wind-steer');
    fixture.componentRef.setInput('theme', {} as ITheme);
    fixture.detectChanges();
    const dial = fixture.debugElement.query(By.directive(SvgWindsteerComponent)).componentInstance as unknown as Record<string, () => number | undefined>;
    return {
      options,
      send: (key: string, value: number | null) => callbacks[key]({ data: { value, timestamp: null }, state: 'normal' } as IPathUpdate),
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
      expect(dialInput('twaEnabled')).toBe(shown);

      send('headingPath', 90);
      expect(dialInput('twaEnabled')).toBe(true);

      send('headingPath', null);
      expect(dialInput('twaEnabled')).toBe(shown);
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
