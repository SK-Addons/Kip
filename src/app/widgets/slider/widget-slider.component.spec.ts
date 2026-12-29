import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WidgetRuntimeDirective } from '../../widget-kit/runtime/widget-runtime.directive';
import { WidgetDataDirective } from '../../widget-kit/runtime/widget-data.directive';
import type { ITheme } from '../../core/theme/theme.service';
import { FRESH_STALENESS, IPathUpdate, type IPathStaleness } from '../../core/data/data.service';
import { formatNumber } from '../../widget-kit/text/number-format.util';
import type { WidgetConfig } from '../../core/widget/widget-config';
import { SignalkRequestsService, skRequest } from '../../core/signalk/signalk-requests.service';
import { WidgetSliderComponent } from './widget-slider.component';
import { DEFAULT_CONFIG } from './widget-slider.config';

describe('WidgetSliderComponent', () => {
  let fixture: ComponentFixture<WidgetSliderComponent>;
  let track: HTMLElement;
  let answers: Subject<skRequest>;
  let setFromServer: (value: number | null, staleness?: IPathStaleness) => void;
  const options = signal<WidgetConfig>({});
  const putRequest = vi.fn<(path: string, value: unknown, uuid: string, errorLabel?: string) => string | null>();

  /** Values of the PUTs, in order. */
  const sent = () => putRequest.mock.calls.map(([, value]) => value);
  const answer = (statusCode = 200) =>
    answers.next({ requestId: `put-${putRequest.mock.calls.length}`, state: 'COMPLETED', statusCode });
  const pointer = (type: string, percent: number) => track.dispatchEvent(new MouseEvent(type, { clientX: percent, bubbles: true }));
  const press = (percent: number) => pointer('pointerdown', percent);
  const move = (percent: number) => pointer('pointermove', percent);
  const release = () => pointer('pointerup', 0);
  const knob = () => {
    fixture.detectChanges();
    return Number(track.getAttribute('aria-valuenow'));
  };

  beforeEach(async () => {
    vi.useFakeTimers();
    putRequest.mockReset().mockImplementation(() => `put-${putRequest.mock.calls.length}`);
    answers = new Subject<skRequest>();
    const { gaugePath } = DEFAULT_CONFIG.paths;
    options.set({ ...DEFAULT_CONFIG, paths: { gaugePath: { ...gaugePath, path: 'self.light' } } });
    await TestBed.configureTestingModule({
      imports: [WidgetSliderComponent],
      providers: [
        { provide: WidgetRuntimeDirective, useValue: { options } },
        {
          provide: WidgetDataDirective,
          useValue: {
            observe: (_path: string, next: (update: IPathUpdate) => void) => {
              setFromServer = (value, staleness = FRESH_STALENESS) => next({ data: { value, timestamp: null }, state: 'normal', staleness } as IPathUpdate);
            }
          }
        },
        { provide: SignalkRequestsService, useValue: { putRequest, subscribeRequest: () => answers } }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(WidgetSliderComponent);
    fixture.componentRef.setInput('id', 'slider');
    fixture.componentRef.setInput('type', 'widget-slider');
    fixture.componentRef.setInput('theme', {} as ITheme);
    fixture.detectChanges();
    track = fixture.nativeElement.querySelector('.track-area');
    track.setPointerCapture = vi.fn();
    vi.spyOn(track, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 100, 20)); // 1 px is 1%
    setFromServer(0.2);
  });

  afterEach(() => vi.useRealTimers());

  it('keeps its drag from being a swipe', () => {
    expect(track.closest('[data-no-swipe]')).not.toBeNull();
  });

  it('sends the value at each pause of a drag, and not again when it is released there', () => {
    press(20);
    move(40);
    vi.advanceTimersByTime(250);
    move(60);
    vi.advanceTimersByTime(250);
    release();
    vi.advanceTimersByTime(250);

    expect(sent()).toEqual([0.4, 0.6]);
  });

  it('sends the value once when a drag without a pause is released, however long it was', () => {
    press(20);
    for (let i = 0; i < 70; i++) {
      move(30 + (i % 10));
      vi.advanceTimersByTime(100);
    }
    expect(sent()).toEqual([]);

    move(55);
    release();
    vi.advanceTimersByTime(250);

    expect(sent()).toEqual([0.55]);
  });

  it('sends the same value again in a new drag, as another device can have changed it', () => {
    press(0);
    release();
    answer();
    setFromServer(0);
    setFromServer(0.8);
    expect(knob()).toBe(80);

    press(0);
    release();

    expect(sent()).toEqual([0, 0]);
  });

  it('does not jump back while the device still gives its old value', () => {
    press(50);
    release();
    setFromServer(0.2);
    answer();
    setFromServer(0.2);
    expect(knob()).toBe(50);

    setFromServer(0.5);
    expect(knob()).toBe(50);
  });

  it('follows a change made elsewhere as soon as the PUT is answered', () => {
    press(50);
    vi.advanceTimersByTime(250);
    answer();
    setFromServer(0.5);
    release();

    setFromServer(0.9);

    expect(knob()).toBe(90);
  });

  it('never sends a server value', () => {
    press(50);
    release();
    answer();
    setFromServer(0.9);
    vi.advanceTimersByTime(250);

    expect(sent()).toEqual([0.5]);
  });

  it('goes back to the server value when the PUT is refused', () => {
    press(50);
    release();

    answer(403);

    expect(knob()).toBe(20);
  });

  it('follows the server again when the PUT is never answered', () => {
    press(50);
    release();
    vi.advanceTimersByTime(4900);
    setFromServer(0.3);
    expect(knob()).toBe(50);

    vi.advanceTimersByTime(200);
    setFromServer(0.3);

    expect(knob()).toBe(30);
  });

  it('sends one value for several key presses', () => {
    for (let i = 0; i < 3; i++) track.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    vi.advanceTimersByTime(250);

    expect(sent()).toEqual([0.23]);
  });

  it('rests at the start, shows "--" and looks disabled with no reading, and still sends a value', () => {
    setFromServer(null);
    fixture.detectChanges();
    const slider = fixture.nativeElement.querySelector('.slider') as HTMLElement;
    expect(slider.classList.contains('no-reading')).toBe(true);
    expect(fixture.nativeElement.querySelector('.knob-text')?.textContent?.trim()).toBe('--');
    expect(track.hasAttribute('aria-valuenow')).toBe(false);
    expect(track.getAttribute('aria-valuetext')).toBe('No reading');

    press(60);
    release();
    expect(knob()).toBe(60);
    expect(slider.classList.contains('no-reading')).toBe(false);
    expect(sent()).toHaveLength(1);
  });

  it('keeps its last value while stale', () => {
    setFromServer(null, { stale: true, since: null, lastValue: 0.2 });
    expect(knob()).toBe(20);
    expect(fixture.nativeElement.querySelector('.no-reading')).toBeNull();
  });

  it('goes back to the last known value when the path goes stale after an answered PUT', () => {
    press(80);
    release();
    const stale = { stale: true, since: null, lastValue: 0.2 };
    setFromServer(null, stale);
    expect(knob()).toBe(80);

    answer();
    setFromServer(null, stale);
    expect(knob()).toBe(20);
  });

  it('writes the value as the browser does', () => {
    options.update(config => ({ ...config, sliderValueDisplay: 'value', displayScale: { lower: 0, upper: 10000, type: 'linear' } }) as WidgetConfig);
    fixture.detectChanges();
    setFromServer(2500);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.knob-text').textContent).toBe(formatNumber(2500, 2));
  });

  it('goes back to "no reading" when the PUT is refused and the path has no reading', () => {
    setFromServer(null);
    press(60);
    release();
    answer(403);
    fixture.detectChanges();
    const slider = fixture.nativeElement.querySelector('.slider') as HTMLElement;
    expect(slider.classList.contains('no-reading')).toBe(true);
    expect(track.getAttribute('aria-valuetext')).toBe('No reading');
  });
});
