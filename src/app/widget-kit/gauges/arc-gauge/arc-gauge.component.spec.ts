import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { NO_READING, type Reading } from '../../../core/widget/widget-reading';
import type { ElectricalBand } from '../../devices/electrical-format';
import { StaleGroupDirective } from '../../stale/stale-group.directive';
import { StaleReadingDirective } from '../../stale/stale-reading.directive';
import { ArcGaugeComponent } from './arc-gauge.component';

@Component({
  selector: 'test-host',
  template: `<arc-gauge kipStaleGroup [reading]="reading()" [pct]="pct()" color="red" [bands]="bands()"><span [kipStale]="centre()">62 A</span></arc-gauge>`,
  imports: [ArcGaugeComponent, StaleGroupDirective, StaleReadingDirective]
})
class HostComponent {
  public reading = signal<Reading<number>>({ ...NO_READING, value: 62, received: true });
  public centre = signal(false);
  public pct = signal(40);
  public bands = signal<ElectricalBand[]>([]);
}

describe('ArcGaugeComponent', () => {
  const setup = () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    return { fixture, host: fixture.componentInstance, all: (selector: string) => [...host.querySelectorAll(selector)] };
  };
  beforeEach(() => TestBed.resetTestingModule());

  it('fills the arc in its colour, with its content in the centre', () => {
    const { all } = setup();
    expect(all('.arc-value').map(path => [path.getAttribute('stroke'), path.getAttribute('stroke-dasharray')])).toEqual([['red', '40 100']]);
    expect(all('.arc-text')[0].textContent).toBe('62 A');
  });

  it('draws nothing on the track when empty: a round end would show as a dot', () => {
    const { fixture, host, all } = setup();
    host.pct.set(0);
    fixture.detectChanges();
    expect(all('.arc-value')).toEqual([]);
    expect(all('.arc-track')).toHaveLength(1);
  });

  it('draws the zones', () => {
    const { fixture, host, all } = setup();
    host.bands.set([{ left: 75, width: 25, color: 'orange' }]);
    fixture.detectChanges();
    expect(all('.arc-band').map(path => [path.getAttribute('stroke'), path.getAttribute('stroke-dasharray')])).toEqual([['orange', '0 75 25 100']]);
  });

  it('masks the arc alone, or as a whole with its centre when both are stale', () => {
    const { fixture, host, all } = setup();
    host.reading.update(reading => ({ ...reading, staleness: { ...reading.staleness, stale: true } }));
    fixture.detectChanges();
    expect(all('.kip-stale-mask').map(element => element.className)).toEqual([expect.stringContaining('arc-dial')]);
    host.centre.set(true);
    fixture.detectChanges();
    expect(all('.kip-stale-mask').map(element => element.tagName)).toEqual(['ARC-GAUGE']);
  });
});
