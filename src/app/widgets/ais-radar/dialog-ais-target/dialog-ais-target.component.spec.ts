import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import type { AisTrack } from '../../../core/data/ais-processing.service';
import { formatNumber } from '../../../widget-kit/text/number-format.util';
import { elementText } from '../../../../test-helpers/element-text';
import { DialogAisTargetComponent } from './dialog-ais-target.component';

describe('DialogAisTargetComponent', () => {
  function values(track: Record<string, unknown>): Record<string, string> {
    const fixture = TestBed.createComponent(DialogAisTargetComponent);
    fixture.componentRef.setInput('track', { type: 'vessel', id: 'v', mmsi: '366123456', ais: {}, ...track } as unknown as AisTrack);
    fixture.detectChanges();
    return Object.fromEntries(Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.ais-dialog-value'))
      .map(value => [elementText(value.previousElementSibling), elementText(value)]));
  }

  it('shows the speed in knots, from the metres per second of Signal K', () => {
    expect(Object.values(values({ speedOverGround: 5 }))).toContain(`${formatNumber(9.7, 1)} kn`);
  });

  it('shows the length and the beam with the decimals they have', () => {
    const fixture = TestBed.createComponent(DialogAisTargetComponent);
    fixture.componentRef.setInput('track', { type: 'vessel', id: 'v', ais: {}, design: { length: { overall: 42 }, beam: 12.5 } } as unknown as AisTrack);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('.ais-vessel-description')?.textContent?.trim()).toBe(`42m x ${formatNumber(12.5, 1)}m`);
  });

  it('shows dashes without a speed', () => {
    expect(Object.values(values({}))).toContain('-- kn');
  });

  it('shows the course and the turn rate in degrees', () => {
    const shown = Object.values(values({ courseOverGroundTrue: Math.PI / 2, rateOfTurn: -Math.PI / 180 / 60 * 12 }));
    expect(shown).toContain('90° T');
    expect(shown).toContain('Port 12°/min');
  });
});
