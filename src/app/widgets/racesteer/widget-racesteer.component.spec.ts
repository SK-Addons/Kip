import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WidgetRuntimeDirective } from '../../core/widget/widget-runtime.directive';
import { WidgetDataDirective } from '../../core/widget/widget-data.directive';
import type { IWidgetPath } from '../../core/interfaces/widgets-interface';
import type { WidgetConfig } from '../../core/widget/widget-config';
import type { ITheme } from '../../core/theme/theme.service';
import type { IPathUpdate } from '../../core/data/data.service';
import { UnitsService } from '../../core/data/units.service';
import { SvgRacesteerComponent } from './svg-racesteer/svg-racesteer.component';
import { WidgetRacesteerComponent } from './widget-racesteer.component';
import { DEFAULT_CONFIG } from './widget-racesteer.config';

const DIRECTION = 'self.environment.wind.directionTrue';

describe('WidgetRacesteerComponent', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  /** The widget, the values sent to it, and what its dial is given. */
  const create = (config: WidgetConfig = {}, trueWindPath?: string) => {
    const callbacks: Record<string, (update: IPathUpdate) => void> = {};
    const paths = { ...DEFAULT_CONFIG.paths as Record<string, IWidgetPath> };
    if (trueWindPath) paths['trueWindAngle'] = { ...paths['trueWindAngle'], path: trueWindPath };
    const options = signal<WidgetConfig>({ ...DEFAULT_CONFIG, ...config, paths });
    TestBed.configureTestingModule({
      imports: [WidgetRacesteerComponent],
      providers: [
        { provide: WidgetRuntimeDirective, useValue: { options } },
        { provide: WidgetDataDirective, useValue: { observe: (key: string, next: (update: IPathUpdate) => void) => { callbacks[key] = next; } } },
        { provide: UnitsService, useValue: { getSymbol: () => 'kn' } }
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
      options,
      dialInput,
      send: (key: string, value: number | null) => callbacks[key]({ data: { value, timestamp: null }, state: 'normal' } as IPathUpdate),
      sector: () => [dialInput('trueWindMinHistoric'), dialInput('trueWindMaxHistoric')]
    };
  };

  it('gives the dial no value before the data arrives', () => {
    const { dialInput } = create();

    expect(dialInput('headingEnabled')).toBe(false);
    expect(['trueWindAngle', 'targetAngle', 'driftSet', 'driftFlow', 'waypointBearing'].map(dialInput)).toEqual([null, null, null, null, null]);
  });

  it('gives the dial no value when the data stops, instead of 0', () => {
    const { send, dialInput } = create();
    send('headingPath', 130);
    send('trueWindAngle', 45);
    send('set', 180);
    send('drift', 0.5);
    expect(['headingEnabled', 'trueWindAngle', 'driftSet', 'driftFlow'].map(dialInput)).toEqual([true, 45, 180, 0.5]);

    ['headingPath', 'trueWindAngle', 'set', 'drift'].forEach(key => send(key, null));

    expect(['headingEnabled', 'trueWindAngle', 'driftSet', 'driftFlow'].map(dialInput)).toEqual([false, null, null, null]);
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

    it.each(['headingPath', 'appWindAngle'])('is empty when the data of %s stops', key => {
      const { send, sector } = create();
      send('appWindAngle', 30);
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
