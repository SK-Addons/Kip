import { DestroyRef, EnvironmentInjector, inject, onIdle, runInInjectionContext, Service } from '@angular/core';
import { filter, firstValueFrom } from 'rxjs';
import { ConnectionState, ConnectionStateMachine } from '../signalk/connection-state-machine.service';

/** Time left to what has just opened to load and draw, before anything loads ahead. */
export const SETTLE_MS = 3_000;

/** Time left to KIP between two loads, also in a browser that cannot tell when it is idle (no `requestIdleCallback`). */
export const PAUSE_MS = 50;

/** What loads ahead first: the widgets the user's dashboards show, then KIP's pages, then what they may never use. */
export enum LoadOrder { Dashboards, Pages, Rest }

const pause = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

interface IWaitingLoad {
  load: () => Promise<unknown>;
  order: LoadOrder;
  settled: () => void;
}

/**
 * Loads code ahead of its first use without getting in the way: nothing starts until what has just opened had time to
 * draw, then one thing loads at a time, each when the browser is idle.
 *
 * It waits while the connection to the server is lost: some browsers remember that a file could not be loaded, and do
 * not try it again until KIP restarts.
 *
 * When one cannot be loaded, the server is away or KIP changed there: the others are given up, and load when they are
 * used.
 */
@Service()
export class IdleLoaderService {
  private readonly injector = inject(EnvironmentInjector);
  private readonly connection = inject(ConnectionStateMachine);
  private waiting: IWaitingLoad[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.timer);
      this.giveUp();
    });
  }

  /**
   * Loads something once KIP is idle.
   *
   * @param load Loads it, and fails when it cannot be. It does nothing when it is already loaded.
   * @param order What it goes before and after. In the same order, first asked, first loaded.
   * @returns Settles once it is loaded or given up; it never fails.
   * @example void idleLoader.load(() => import('./page.component'), LoadOrder.Pages);
   */
  public load(load: () => Promise<unknown>, order: LoadOrder): Promise<void> {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.run(), SETTLE_MS);
    return new Promise(settled => {
      this.waiting.push({ load, order, settled });
      this.waiting.sort((a, b) => a.order - b.order);
    });
  }

  private async run(): Promise<void> {
    if (this.running) return;
    this.running = true;
    while (this.waiting.length) {
      await this.connected();
      await runInInjectionContext(this.injector, () => onIdle());
      if (this.connection.currentState !== ConnectionState.Connected) continue; // lost while the browser was busy
      const next = this.waiting.shift();
      if (!next) break; // all given up meanwhile
      try {
        await next.load();
      } catch {
        this.giveUp();
      }
      next.settled();
      await pause(PAUSE_MS);
    }
    this.running = false;
  }

  /** Waits for the connection; once it is back, the live data and a new session draw first. */
  private async connected(): Promise<void> {
    while (this.connection.currentState !== ConnectionState.Connected) {
      await firstValueFrom(this.connection.state$.pipe(filter(state => state === ConnectionState.Connected)), { defaultValue: null });
      await pause(SETTLE_MS);
    }
  }

  private giveUp(): void {
    this.waiting.splice(0).forEach(({ settled }) => settled());
  }
}
