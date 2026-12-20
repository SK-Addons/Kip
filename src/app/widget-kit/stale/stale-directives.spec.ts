import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import type { IPathStaleness } from '../../core/services/data.service';
import { StaleGroupDirective } from './stale-group.directive';
import { StaleReadingDirective } from './stale-reading.directive';
import { OuterStaleGroup, StaleGroup } from './stale-group';

const STALE: IPathStaleness = { stale: true, since: new Date(2026, 0, 1, 10, 2), lastValue: 12.5 };

@Component({
  imports: [StaleGroupDirective, StaleReadingDirective],
  template: `
    <div class="card" kipStaleGroup>
      <div class="row" kipStaleGroup>
        <span class="volts" [kipStale]="volts()">12.5 V</span>
        <span class="amps" [kipStale]="amps()">-0.6 A</span>
      </div>
      @if (showTemp()) {
        <span class="temp" [kipStale]="temp()">21 °C</span>
      }
    </div>
    <span class="alone" [kipStale]="alone()" [kipStaleMarker]="aloneMarker()">3.8 bar</span>
  `
})
class HostComponent {
  public readonly volts = signal<IPathStaleness | boolean | null>(null);
  public readonly amps = signal<IPathStaleness | boolean | null>(null);
  public readonly temp = signal<IPathStaleness | boolean | null>(null);
  public readonly showTemp = signal(true);
  public readonly alone = signal<IPathStaleness | boolean | null>(null);
  public readonly aloneMarker = signal(true);
}

describe('kipStale and kipStaleGroup', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;

  const el = (selector: string): HTMLElement => fixture.nativeElement.querySelector(selector);
  const state = (selector: string) => {
    const e = el(selector);
    return { stale: e.classList.contains('kip-stale'), mark: e.classList.contains('kip-stale-mark'), description: e.getAttribute('aria-description') };
  };
  const render = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [HostComponent] }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    await render();
  });

  it('shows nothing while every reading is fresh', () => {
    for (const selector of ['.card', '.row', '.volts', '.amps', '.temp', '.alone']) {
      expect(state(selector)).toEqual({ stale: false, mark: false, description: null });
      expect(el(selector).classList.contains('kip-stale-target')).toBe(true);
    }
  });

  it('marks a stale reading among fresh ones, in a group or alone, also for screen readers', async () => {
    host.amps.set(STALE);
    host.alone.set(STALE);
    await render();
    expect(state('.amps')).toEqual({ stale: true, mark: true, description: 'Stale data' });
    expect(state('.alone')).toEqual({ stale: true, mark: true, description: 'Stale data' });
    expect(state('.row')).toEqual({ stale: false, mark: false, description: null });
    expect(state('.volts').stale).toBe(false);
  });

  it('moves the marker to the group when all its readings are stale', async () => {
    host.volts.set(STALE);
    host.amps.set(true);
    await render();
    expect(state('.row')).toEqual({ stale: true, mark: true, description: 'Stale data' });
    expect(state('.volts')).toEqual({ stale: true, mark: false, description: null });
    expect(state('.amps')).toEqual({ stale: true, mark: false, description: null });
    expect(state('.card').stale).toBe(false);
  });

  it('moves the marker up nested groups, and back down when one reading is fresh again', async () => {
    host.volts.set(true);
    host.amps.set(true);
    host.temp.set(true);
    await render();
    expect(state('.card')).toMatchObject({ stale: true, mark: true });
    expect(state('.row')).toMatchObject({ stale: true, mark: false });
    expect(state('.temp')).toMatchObject({ stale: true, mark: false });

    host.temp.set(null);
    await render();
    expect(state('.card')).toMatchObject({ stale: false, mark: false });
    expect(state('.row')).toMatchObject({ stale: true, mark: true });
  });

  it('greys without a marker when an outer element carries it', async () => {
    host.alone.set(STALE);
    host.aloneMarker.set(false);
    await render();
    expect(state('.alone')).toEqual({ stale: true, mark: false, description: null });
  });

  it('forgets a reading that leaves the page', async () => {
    host.volts.set(true);
    host.amps.set(true);
    await render();
    expect(state('.card').mark).toBe(false);
    host.showTemp.set(false);
    await render();
    expect(state('.card')).toMatchObject({ stale: true, mark: true });
  });
});

const wholeWidgetStale = signal(false);

@Component({
  imports: [StaleGroupDirective, StaleReadingDirective],
  providers: [{ provide: StaleGroup, useFactory: () => new OuterStaleGroup(wholeWidgetStale) }],
  template: `
    <div class="row" kipStaleGroup><span class="volts" [kipStale]="true">12.5 V</span></div>
    <span class="alone" [kipStale]="true">3.8 bar</span>
  `
})
class WidgetInHostComponent {}

describe('kipStale inside the widget host', () => {
  it('leaves the marker to the host while it marks the whole widget', async () => {
    await TestBed.configureTestingModule({ imports: [WidgetInHostComponent] }).compileComponents();
    const fixture = TestBed.createComponent(WidgetInHostComponent);
    const marked = () => ['.row', '.alone'].map(selector => {
      const e: HTMLElement = fixture.nativeElement.querySelector(selector);
      return [e.classList.contains('kip-stale-mark'), e.getAttribute('aria-description')];
    });
    wholeWidgetStale.set(false);
    fixture.detectChanges();
    expect(marked()).toEqual([[true, 'Stale data'], [true, 'Stale data']]);

    wholeWidgetStale.set(true);
    fixture.detectChanges();
    expect(marked()).toEqual([[false, null], [false, null]]);
    expect(fixture.nativeElement.querySelector('.row').classList.contains('kip-stale')).toBe(true);
  });
});
