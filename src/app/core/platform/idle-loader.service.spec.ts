import { provideIdleServiceWith, Service } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BehaviorSubject } from 'rxjs';
import { ConnectionState, ConnectionStateMachine } from '../signalk/connection-state-machine.service';
import { IdleLoaderService, LoadOrder, PAUSE_MS, SETTLE_MS } from './idle-loader.service';

/** A browser that is idle only when a test says so. */
@Service()
class IdleWhenTold {
  private waiting: (() => void)[] = [];
  requestOnIdle(callback: () => void): number { return this.waiting.push(callback); }
  cancelOnIdle(): void { this.waiting = []; }
  async idle(times = 1): Promise<void> {
    for (let time = 0; time < times; time++) {
      this.waiting.splice(0).forEach(callback => callback());
      await vi.advanceTimersByTimeAsync(PAUSE_MS);
    }
  }
}

describe('IdleLoaderService', () => {
  let loader: IdleLoaderService;
  let browser: IdleWhenTold;
  let loaded: string[];
  let state$: BehaviorSubject<ConnectionState>;
  const loads = (name: string) => async () => { loaded.push(name); };

  beforeEach(() => {
    vi.useFakeTimers();
    loaded = [];
    state$ = new BehaviorSubject<ConnectionState>(ConnectionState.Connected);
    TestBed.configureTestingModule({ providers: [provideIdleServiceWith(IdleWhenTold), { provide: ConnectionStateMachine, useValue: { state$, get currentState() { return state$.value; } } }] });
    loader = TestBed.inject(IdleLoaderService);
    browser = TestBed.inject(IdleWhenTold);
  });

  afterEach(() => vi.useRealTimers());

  it('waits until what has just opened has drawn, then until the browser is idle', async () => {
    void loader.load(loads('page'), LoadOrder.Pages);
    await browser.idle();
    await vi.advanceTimersByTimeAsync(SETTLE_MS);
    expect(loaded).toEqual([]);

    await browser.idle();
    expect(loaded).toEqual(['page']);
  });

  it('loads one thing at a time, each when the browser is idle', async () => {
    let finish!: () => void;
    void loader.load(() => new Promise<void>(resolve => { finish = resolve; }), LoadOrder.Pages);
    void loader.load(loads('second'), LoadOrder.Pages);
    await vi.advanceTimersByTimeAsync(SETTLE_MS);
    await browser.idle(3);
    expect(loaded).toEqual([]);

    finish();
    await vi.advanceTimersByTimeAsync(PAUSE_MS);
    expect(loaded).toEqual([]);

    await browser.idle();
    expect(loaded).toEqual(['second']);
  });

  it('loads the widgets of the dashboards first, then the pages, then the rest, whenever they were asked', async () => {
    void loader.load(loads('rest'), LoadOrder.Rest);
    void loader.load(loads('page 1'), LoadOrder.Pages);
    void loader.load(loads('page 2'), LoadOrder.Pages);
    await vi.advanceTimersByTimeAsync(SETTLE_MS);
    void loader.load(loads('dashboard'), LoadOrder.Dashboards);
    await browser.idle(4);

    expect(loaded).toEqual(['dashboard', 'page 1', 'page 2', 'rest']);
  });

  it('waits while the connection to the server is lost, then until KIP has drawn again', async () => {
    state$.next(ConnectionState.WebSocketRetrying);
    void loader.load(loads('page'), LoadOrder.Pages);
    await vi.advanceTimersByTimeAsync(SETTLE_MS);
    await browser.idle();
    expect(loaded).toEqual([]);

    state$.next(ConnectionState.Connected);
    await browser.idle();
    expect(loaded).toEqual([]);

    await vi.advanceTimersByTimeAsync(SETTLE_MS);
    await browser.idle();
    expect(loaded).toEqual(['page']);
  });

  it('loads nothing when the connection was lost while the browser was busy', async () => {
    void loader.load(loads('page'), LoadOrder.Pages);
    await vi.advanceTimersByTimeAsync(SETTLE_MS);
    state$.next(ConnectionState.WebSocketRetrying);
    await browser.idle();
    expect(loaded).toEqual([]);

    state$.next(ConnectionState.Connected);
    await vi.advanceTimersByTimeAsync(SETTLE_MS);
    await browser.idle();
    expect(loaded).toEqual(['page']);
  });

  it('gives up the others when one cannot be loaded, and loads again what is asked later', async () => {
    const failed = loader.load(() => Promise.reject(new Error('offline')), LoadOrder.Pages);
    const other = loader.load(loads('other'), LoadOrder.Rest);
    await vi.advanceTimersByTimeAsync(SETTLE_MS);
    await browser.idle(2);
    await expect(Promise.all([failed, other])).resolves.toBeDefined();
    expect(loaded).toEqual([]);

    void loader.load(loads('later'), LoadOrder.Pages);
    await vi.advanceTimersByTimeAsync(SETTLE_MS);
    await browser.idle();
    expect(loaded).toEqual(['later']);
  });
});
