import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { WidgetHorizonComponent } from './widget-horizon.component';
import * as horizon from './widget-horizon.config';
import { DEFAULT_CONFIG, PATHS } from './widget-horizon.config';
import { WidgetRuntimeDirective } from '../../widget-kit/runtime/widget-runtime.directive';
import { WidgetDataDirective } from '../../widget-kit/runtime/widget-data.directive';
import type { IWidgetPath } from '../../core/interfaces/widgets-interface';
import type { WidgetConfig } from '../../core/widget/widget-config';
import { resolvedConfig } from '../../core/widget/widget-paths';
import { Subject } from 'rxjs';
import type { IPathUpdateWithPath } from '../../core/data/data.service';
import { FakeWidgetData } from '../../../test-helpers/fake-widget-data';

const THEME = {
  contrast: '#ffffff',
  contrastDim: '#cccccc',
  contrastDimmer: '#999999',
  zoneNominal: '#00ff00',
  zoneWarn: '#ffff00',
  zoneAlarm: '#ff0000',
  zoneAlert: '#ff00ff',
  zoneEmergency: '#0000ff'
};

type PathKey = 'gaugePitchPath' | 'gaugeRollPath';

/** Default config, with sampleTime 25 so gaugeTweenMs() is 0 and the needles move at once. */
function configWith(overrides: Partial<WidgetConfig> = {}, paths: Partial<Record<PathKey, string | null>> = {}): WidgetConfig {
  const base = resolvedConfig(horizon, {});
  const basePaths = base.paths as Record<PathKey, IWidgetPath>;
  const pathFor = (key: PathKey): IWidgetPath => ({
    ...basePaths[key],
    path: key in paths ? paths[key] ?? null : basePaths[key].path,
    sampleTime: 25
  } as IWidgetPath);
  return {
    ...base,
    paths: { gaugePitchPath: pathFor('gaugePitchPath'), gaugeRollPath: pathFor('gaugeRollPath') },
    ...overrides
  } as WidgetConfig;
}

describe('WidgetHorizonComponent', () => {
  let fixture: ComponentFixture<WidgetHorizonComponent>;
  let data: FakeWidgetData;
  let live: Record<PathKey, Subject<IPathUpdateWithPath>>;

  function render(config: WidgetConfig): HTMLElement {
    TestBed.configureTestingModule({
      imports: [WidgetHorizonComponent],
      providers: [
        { provide: WidgetRuntimeDirective, useValue: { options: signal(config) } },
        { provide: WidgetDataDirective, useValue: data }
      ]
    });
    fixture = TestBed.createComponent(WidgetHorizonComponent);
    fixture.componentRef.setInput('id', 'test-id');
    fixture.componentRef.setInput('type', 'widget-horizon');
    fixture.componentRef.setInput('theme', THEME);
    fixture.detectChanges();
    TestBed.tick();
    return fixture.nativeElement as HTMLElement;
  }

  function send(key: PathKey, value: unknown): void {
    data.setReading(key, { value });
    live[key].next(FakeWidgetData.pathUpdate(key, value));
    fixture.detectChanges();
    TestBed.tick();
  }

  /** Signal K declares the path stale after its last value. */
  function expire(key: PathKey, lastValue: number): void {
    data.setReading(key, { value: lastValue, staleness: { stale: true, since: null, lastValue } });
    live[key].next(FakeWidgetData.staleUpdate(key, lastValue));
    fixture.detectChanges();
    TestBed.tick();
  }

  function newData(): void {
    live = { gaugePitchPath: new Subject(), gaugeRollPath: new Subject() };
    data = new FakeWidgetData({ gaugePitchPath: { live$: live.gaugePitchPath }, gaugeRollPath: { live$: live.gaugeRollPath } });
  }

  const readout = (el: HTMLElement, axis: 'pitch' | 'roll') => el.querySelector(`.readout.${axis} .value`)?.textContent?.trim();
  const needles = (el: HTMLElement) => Array.from(el.querySelectorAll('.needle'));
  const turns = (el: HTMLElement) => needles(el).map(n => n.getAttribute('transform'));

  beforeEach(() => newData());

  it('keeps the attitude paths of the Horizon widget, fixed, and its options', () => {
    const cfg = DEFAULT_CONFIG;
    expect(PATHS.gaugePitchPath.path).toBe('self.navigation.attitude.pitch');
    expect(PATHS.gaugeRollPath.path).toBe('self.navigation.attitude.roll');
    expect(PATHS.gaugePitchPath.convertUnitTo).toBe('deg');
    expect('paths' in cfg).toBe(false);
    expect(cfg.gauge).toEqual({ type: 'horizon', showPitch: true, showRoll: true, readoutPosition: 'bottom', sideLabel: true, invertPitch: false, invertRoll: false });
  });

  it('shows the title, dashes and no needles until data arrives', () => {
    const el = render(configWith());
    expect(el.querySelector('widget-title')?.textContent).toContain('Pitch & Heel');
    expect(readout(el, 'pitch')).toBe('--');
    expect(readout(el, 'roll')).toBe('--');
    expect(needles(el).map(n => n.getAttribute('visibility'))).toEqual(['hidden', 'hidden', 'hidden']);
  });

  it('draws roll on the top arc and pitch on the sides, numbered on the top and right ones', () => {
    const el = render(configWith());
    expect(el.querySelectorAll('.track').length).toBe(3);
    // With both axes, only the boat seen from astern has a mast.
    expect(el.querySelector('.side-boat .mast')).toBeNull();
    // Each needle crosses its band at 12 o'clock before the tween turns it.
    expect(needles(el).map(n => n.getAttribute('d'))).toEqual(Array(3).fill('M150 46L150 28'));
    const numerals = Array.from(el.querySelectorAll('.numeral')).map(t => t.textContent?.trim());
    expect(numerals).toEqual(['40', '20', '20', '40', '20', '10', '10', '20']);
  });

  it('only observes the paths that are set', () => {
    render(configWith({}, { gaugeRollPath: null }));
    expect(data.observed).toEqual(['gaugePitchPath']);
  });

  it('turns the needles and the boats with the readings', () => {
    const el = render(configWith());
    send('gaugeRollPath', 10);
    send('gaugePitchPath', 5);
    expect(readout(el, 'roll')).toBe('10°Stbd');
    expect(readout(el, 'pitch')).toBe('5°Up');
    // Scales in order: roll top, pitch right, pitch left. Up turns anticlockwise.
    expect(turns(el)).toEqual(['rotate(10 150 150)', 'rotate(85 150 150)', 'rotate(265 150 150)']);
    expect(el.querySelector('.stern-boat')?.getAttribute('transform')).toBe('rotate(10 0 0)');
    expect(el.querySelector('.side-boat')?.getAttribute('transform')).toBe('rotate(-5 0 0)');
    expect(needles(el).map(n => n.getAttribute('visibility'))).toEqual([null, null, null]);
  });

  it('stops the needles at the arc ends', () => {
    const el = render(configWith());
    send('gaugeRollPath', 60);
    send('gaugePitchPath', -30);
    expect(readout(el, 'roll')).toBe('60°Stbd');
    expect(turns(el)).toEqual(['rotate(40 150 150)', 'rotate(110 150 150)', 'rotate(290 150 150)']);
    // The boats stop there too, clear of the readings.
    expect(el.querySelector('.stern-boat')?.getAttribute('transform')).toBe('rotate(40 0 0)');
    expect(el.querySelector('.side-boat')?.getAttribute('transform')).toBe('rotate(20 0 0)');
  });

  it('reverses an axis with its option', () => {
    const el = render(configWith({ gauge: { type: 'horizon', invertPitch: true, invertRoll: false } }));
    send('gaugePitchPath', 4);
    expect(readout(el, 'pitch')).toBe('4°Down');
    expect(el.querySelector('.side-boat')?.getAttribute('transform')).toBe('rotate(4 0 0)');
  });

  it('shows the range of motion once the reading has moved', () => {
    const el = render(configWith());
    send('gaugeRollPath', -5);
    expect(el.querySelectorAll('.range').length).toBe(0);
    send('gaugeRollPath', 15);
    // A band on the roll arc, none on the pitch arcs.
    expect(el.querySelectorAll('.range').length).toBe(1);
  });

  it('hides the needles and shows dashes for a missing or non-numeric reading', () => {
    const el = render(configWith());
    send('gaugeRollPath', 3.26);
    expect(readout(el, 'roll')).toBe('3°Stbd');
    send('gaugeRollPath', null);
    expect(readout(el, 'roll')).toBe('--');
    send('gaugeRollPath', Number.NaN);
    expect(readout(el, 'roll')).toBe('--');
    expect(needles(el).map(n => n.getAttribute('visibility'))).toEqual(['hidden', 'hidden', 'hidden']);
  });

  it('keeps a stale axis in place, under one mask on its reading and one on the drawing', () => {
    const el = render(configWith());
    const masked = (selector: string) => el.querySelector(selector)?.classList.contains('kip-stale-mask');
    send('gaugeRollPath', 10);
    send('gaugePitchPath', 5);
    expect(el.querySelector('.kip-stale-mask')).toBeNull();

    expire('gaugeRollPath', 10);
    expect(readout(el, 'roll')).toBe('10°Stbd');
    expect(turns(el)[0]).toBe('rotate(10 150 150)');
    expect(needles(el).map(n => n.getAttribute('visibility'))).toEqual([null, null, null]);
    expect(masked('.readout.roll')).toBe(true);
    expect(masked('.drawing')).toBe(true);
    expect(masked('.readout.pitch')).toBe(false);

    send('gaugeRollPath', 12);
    expect(el.querySelector('.kip-stale-mask')).toBeNull();
  });

  it('counts the staleness of the axes shown only', () => {
    const el = render(configWith({ gauge: { type: 'horizon', showPitch: true, showRoll: false } }));
    expect(data.usedReadings()).toEqual(['gaugePitchPath']);
    expire('gaugeRollPath', 10);
    expect(el.querySelector('.kip-stale-mask')).toBeNull();
  });

  it('leaves it to the readings to count as stale, not to the samples of the range', () => {
    render(configWith());
    send('gaugeRollPath', 10);
    expect(data.used.get('gaugeRollPath')).toBe(false);
  });

  it('hides the roll arc, boat and reading with the roll option', () => {
    const el = render(configWith({ gauge: { type: 'horizon', showPitch: true, showRoll: false, invertPitch: false, invertRoll: false } }));
    expect(data.observed).toEqual(['gaugePitchPath']);
    expect(el.querySelector('.readout.roll')).toBeNull();
    expect(el.querySelector('.stern-boat')?.getAttribute('visibility')).toBe('hidden');
    expect(el.querySelector('.side-boat')?.getAttribute('visibility')).toBeNull();
    // Alone, the side view is drawn like the boat seen from astern.
    expect(el.querySelector('.side-boat')?.classList.contains('alone')).toBe(true);
    // With its rig in profile.
    expect(el.querySelector('.side-boat .mast')).not.toBeNull();
    expect(Array.from(el.querySelectorAll('.scale')).map(g => g.getAttribute('visibility'))).toEqual(['hidden', null, null]);
    send('gaugePitchPath', 3);
    expect(readout(el, 'pitch')).toBe('3°Up');
  });

  it('hides the pitch arcs, boat and reading with the pitch option', () => {
    const el = render(configWith({ gauge: { type: 'horizon', showPitch: false, showRoll: true, invertPitch: false, invertRoll: false } }));
    expect(data.observed).toEqual(['gaugeRollPath']);
    expect(el.querySelector('.readout.pitch')).toBeNull();
    expect(el.querySelector('.side-boat')?.getAttribute('visibility')).toBe('hidden');
    expect(el.querySelector('.stern-boat')?.getAttribute('visibility')).toBeNull();
    expect(Array.from(el.querySelectorAll('.scale')).map(g => g.getAttribute('visibility'))).toEqual([null, 'hidden', 'hidden']);
    send('gaugeRollPath', -7);
    expect(readout(el, 'roll')).toBe('7°Port');
  });

  it('puts the readings under the boat by default, or left or right of the dial', () => {
    const position = (el: HTMLElement) => ['left', 'right'].find(c => el.querySelector('.pitch-roll')?.classList.contains(c)) ?? 'bottom';
    expect(position(render(configWith()))).toBe('bottom');
    for (const readoutPosition of ['left', 'right'] as const) {
      TestBed.resetTestingModule();
      newData();
      const el = render(configWith({ gauge: { type: 'horizon', readoutPosition } }));
      expect(position(el)).toBe(readoutPosition);
      expect(el.querySelectorAll('.readouts .readout').length).toBe(2);
    }
  });

  it('hangs the degree sign after the digits, out of their centring', () => {
    const el = render(configWith());
    send('gaugePitchPath', 1);
    expect(el.querySelector('.readout.pitch .value > .symbol > .kip-degree')?.textContent).toBe('°');
  });

  it('shows the degree sign only with a reading', () => {
    const el = render(configWith());
    expect(el.querySelector('.readout.pitch .kip-degree')).toBeNull();
    send('gaugePitchPath', -12);
    expect(el.querySelector('.readout.pitch .kip-degree')?.textContent).toBe('°');
    expect(readout(el, 'pitch')).toBe('12°Down');
  });

  it('shows the values without sign, the side after them as on the Clinometer', () => {
    const el = render(configWith());
    send('gaugeRollPath', -0.4);
    // Rounds to 0: level, whatever the sign.
    expect(readout(el, 'roll')).toBe('0°Level');
    send('gaugeRollPath', -8);
    expect(readout(el, 'roll')).toBe('8°Port');
    expect(el.querySelector('.readout.roll .symbol .side')?.textContent).toBe('Port');
  });

  it('hides the side words with the side labels option', () => {
    const el = render(configWith({ gauge: { type: 'horizon', sideLabel: false } }));
    send('gaugePitchPath', -6);
    expect(readout(el, 'pitch')).toBe('6°');
  });

  it('marks the port and starboard halves of the roll arc only', () => {
    const el = render(configWith());
    expect(el.querySelectorAll('.port').length).toBe(1);
    expect(el.querySelectorAll('.starboard').length).toBe(1);
    expect(el.querySelector('.scale .port')?.getAttribute('d')).toBeTruthy();
  });

  it('opens a config saved by the former Horizon widget, merged over the defaults as the host does', () => {
    const saved = {
      title: 'Horizon',
      paths: {
        gaugePitchPath: { path: 'self.navigation.attitude.pitch', sampleTime: 25 },
        gaugeRollPath: { path: 'self.navigation.attitude.roll', sampleTime: 25 },
      },
      gauge: { type: 'horizon', noFrameVisible: false, faceColor: 'anthracite', invertPitch: true, invertRoll: false },
    };
    const el = render(resolvedConfig(horizon, saved as unknown as WidgetConfig));
    expect(el.querySelector('widget-title')?.textContent).toContain('Horizon');
    expect(data.observed).toEqual(['gaugePitchPath', 'gaugeRollPath']);
    send('gaugePitchPath', 4);
    // Its reverse pitch option still applies.
    expect(readout(el, 'pitch')).toBe('4°Down');
    expect(el.querySelectorAll('.readout').length).toBe(2);
  });
});
