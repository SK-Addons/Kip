import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import type { IPathStaleness } from '../../core/data/data.service';
import { StaleGroupDirective } from './stale-group.directive';
import { StaleReadingDirective } from './stale-reading.directive';
import { OuterStaleGroup, StaleGroup } from './stale-group';
import type { StaleInput } from './stale-reading';
import { NO_READING } from '../../core/widget/widget-reading';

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
    <span class="alone" [kipStale]="alone()">3.8 bar</span>
  `
})
class HostComponent {
  public readonly volts = signal<StaleInput>(null);
  public readonly amps = signal<StaleInput>(null);
  public readonly temp = signal<IPathStaleness | boolean | null>(null);
  public readonly showTemp = signal(true);
  public readonly alone = signal<IPathStaleness | boolean | null>(null);
}

describe('kipStale and kipStaleGroup', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;

  const el = (selector: string): HTMLElement => fixture.nativeElement.querySelector(selector);
  const state = (selector: string) => {
    const e = el(selector);
    return { mask: e.classList.contains('kip-stale-mask'), description: e.getAttribute('aria-description') };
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
      expect(state(selector)).toEqual({ mask: false, description: null });
      expect(el(selector).classList.contains('kip-stale-target')).toBe(true);
    }
  });

  it('masks a stale reading among fresh ones, in a group or alone, also for screen readers', async () => {
    host.amps.set(STALE);
    host.alone.set(STALE);
    await render();
    expect(state('.amps')).toEqual({ mask: true, description: 'Stale data' });
    expect(state('.alone')).toEqual({ mask: true, description: 'Stale data' });
    expect(state('.row')).toEqual({ mask: false, description: null });
    expect(state('.volts').mask).toBe(false);
  });

  it('shows one mask, on the outer group, when all in its groups is stale', async () => {
    host.volts.set(STALE);
    host.amps.set(STALE);
    host.temp.set(STALE);
    await render();
    expect(state('.card').mask).toBe(true);
    expect(['.row', '.volts', '.amps', '.temp'].map(selector => state(selector).mask)).toEqual([false, false, false, false]);
  });

  it('does not count a reading that received nothing', async () => {
    host.volts.set(NO_READING);
    host.amps.set(STALE);
    await render();
    expect(state('.row').mask).toBe(true);
    host.amps.set(NO_READING);
    host.temp.set(STALE);
    await render();
    expect(state('.row').mask).toBe(false);
    expect(state('.card').mask).toBe(true);
  });

  it('moves the mask to the group when all its readings are stale', async () => {
    host.volts.set(STALE);
    host.amps.set(true);
    await render();
    expect(state('.row')).toEqual({ mask: true, description: 'Stale data' });
    expect(state('.volts')).toEqual({ mask: false, description: null });
    expect(state('.amps')).toEqual({ mask: false, description: null });
    expect(state('.card').mask).toBe(false);
  });

  it('moves the mask up nested groups, and back down when one reading is fresh again', async () => {
    host.volts.set(true);
    host.amps.set(true);
    host.temp.set(true);
    await render();
    expect(state('.card')).toMatchObject({ mask: true });
    expect(state('.row')).toMatchObject({ mask: false });
    expect(state('.temp')).toMatchObject({ mask: false });

    host.temp.set(null);
    await render();
    expect(state('.card')).toMatchObject({ mask: false });
    expect(state('.row')).toMatchObject({ mask: true });
  });

  it('forgets a reading that leaves the page', async () => {
    host.volts.set(true);
    host.amps.set(true);
    await render();
    expect(state('.card').mask).toBe(false);
    host.showTemp.set(false);
    await render();
    expect(state('.card')).toMatchObject({ mask: true });
  });
});

const wholeWidgetStale = signal(false);

@Component({
  imports: [StaleGroupDirective, StaleReadingDirective],
  providers: [{ provide: StaleGroup, useFactory: () => new OuterStaleGroup(wholeWidgetStale) }],
  template: `
    <div class="row" kipStaleGroup [kipStaleGroupLive]="live()"><span class="volts" [kipStale]="true">12.5 V</span></div>
    <span class="alone" [kipStale]="true">3.8 bar</span>
  `
})
class WidgetInHostComponent {
  public readonly live = signal(false);
}

describe('kipStale inside the widget host', () => {
  it('leaves the mask to the host while it covers the whole widget', async () => {
    await TestBed.configureTestingModule({ imports: [WidgetInHostComponent] }).compileComponents();
    const fixture = TestBed.createComponent(WidgetInHostComponent);
    const marked = () => ['.row', '.alone'].map(selector => {
      const e: HTMLElement = fixture.nativeElement.querySelector(selector);
      return [e.classList.contains('kip-stale-mask'), e.getAttribute('aria-description')];
    });
    wholeWidgetStale.set(false);
    fixture.detectChanges();
    expect(marked()).toEqual([[true, 'Stale data'], [true, 'Stale data']]);

    wholeWidgetStale.set(true);
    fixture.detectChanges();
    expect(marked()).toEqual([[false, null], [false, null]]);

    // Something live in a group: neither it nor the host masks it, and the readings take their own.
    fixture.componentInstance.live.set(true);
    fixture.detectChanges();
    expect(marked()).toEqual([[false, null], [true, 'Stale data']]);
    expect(fixture.nativeElement.querySelector('.volts').classList.contains('kip-stale-mask')).toBe(true);
  });
});
