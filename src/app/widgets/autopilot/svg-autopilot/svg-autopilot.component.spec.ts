import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatNumber } from '../../../widget-kit/text/number-format.util';
import { SvgAutopilotComponent } from './svg-autopilot.component';

describe('SvgAutopilotComponent', () => {
  let fixture: ComponentFixture<SvgAutopilotComponent>;

  const set = (inputs: Record<string, unknown>) => {
    Object.entries(inputs).forEach(([key, value]) => fixture.componentRef.setInput(key, value));
    fixture.detectChanges();
  };
  const dial = () => fixture.componentInstance['rotatingDial']().nativeElement;
  const angle = () => Number(/rotate\(([\d.]+)/.exec(dial().getAttribute('transform') ?? '')?.[1]);
  const readout = () => fixture.componentInstance['apModeReadout']();

  beforeEach(() => {
    // The browser draws no frame: an animated element stays where it is.
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 1);
    fixture = TestBed.createComponent(SvgAutopilotComponent);
    set({
      apMode: 'auto', targetPilotHeadingTrue: false, autopilotTarget: 90, courseXte: 12, compassHeading: 90,
      headingDirectionTrue: false, appWindAngle: 30, rudderAngle: 5
    });
  });

  afterEach(() => vi.restoreAllMocks());

  it('has no labels on its dial without a heading, and draws the next heading at once', () => {
    expect(dial().classList).not.toContain('no-labels');
    expect(angle()).toBe(270);

    set({ compassHeading: null });
    expect(dial().classList).toContain('no-labels');
    expect(fixture.componentInstance['compassAngle']()).toBeNull();
    expect(angle()).toBe(0);

    set({ compassHeading: 200 });
    expect(dial().classList).not.toContain('no-labels');
    expect(angle()).toBe(160);
  });

  it('keeps the size and place of the wind marker when it turns', () => {
    set({ apMode: 'wind' });
    const marker: SVGGElement = fixture.componentInstance['awaIndicator']().nativeElement;
    expect(marker.getAttribute('transform')).toMatch(/^rotate\(30 /);
    expect(marker.firstElementChild?.getAttribute('transform')).toMatch(/^matrix\(0\.7896/);

    set({ appWindAngle: -45 });
    expect(marker.firstElementChild?.getAttribute('transform')).toMatch(/^matrix\(0\.7896/);
  });

  it('shows north as 0, not 360', () => {
    set({ compassHeading: 359.6, autopilotTarget: 359.7 });
    expect(fixture.componentInstance['compassAngle']()).toBe(0);
    expect(fixture.componentInstance['lockedHdg']()).toBe(0);
  });

  it('keeps the side of a wind target', () => {
    set({ apMode: 'wind', autopilotTarget: -40.2 });
    expect(fixture.componentInstance['lockedHdg']()).toBe(-40);
  });

  it('writes the cross-track error in metres, then in nautical miles', () => {
    set({ apMode: 'route' });
    expect(readout()).toMatchObject({ value: formatNumber(12, 0), unit: 'm', direction: ' Stbd' });

    set({ courseXte: -1852 * 1234.5 });
    expect(readout()).toMatchObject({ value: formatNumber(1234.5, 1), unit: 'nm', direction: ' Port' });

    set({ courseXte: null });
    expect(readout().value).toBe('--');
  });
});
