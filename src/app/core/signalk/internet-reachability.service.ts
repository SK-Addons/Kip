import { computed, DestroyRef, inject, OnDestroy, Service, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { fromEvent, merge } from 'rxjs';
import { AppLifecycleService } from '../platform/app-lifecycle.service';
import { ConnectionStateMachine } from './connection-state-machine.service';

/**
 * Checks whether this display reaches the internet, for as long as the page that shows it is open: that page provides
 * the service, which starts checking with it and stops with it.
 *
 * @example @Component({ providers: [InternetReachabilityService] })
 */
@Service({ autoProvided: false })
export class InternetReachabilityService implements OnDestroy {
  private readonly connectionStateMachine = inject(ConnectionStateMachine);
  private readonly lifecycle = inject(AppLifecycleService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly probeUrl = 'https://www.gstatic.com/generate_204';
  private readonly probeTimeoutMs = 5000;
  private readonly healthyRecheckMs = 60000;
  private readonly retryIntervalsMs = [5000, 30000, 60000];

  private destroyed = false;
  private retryAttempt = 0;
  private checkTimer: ReturnType<typeof setTimeout> | null = null;
  private lastConnectionState: string | null = null;

  readonly isChecking = signal(false);
  readonly isReachable = signal<boolean | null>(null);

  readonly internetAvailable = computed(() => this.isReachable() === true);

  constructor() {
    merge(
      fromEvent(window, 'online'),
      fromEvent(window, 'offline')
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.recheckNow());

    this.lifecycle.resumed$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.recheckNow());

    this.connectionStateMachine.status$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((status) => {
        if (status?.state && status.state !== this.lastConnectionState) {
          this.lastConnectionState = status.state;
          this.recheckNow();
        }
      });

    this.recheckNow();
  }

  private recheckNow(): void {
    this.clearTimer();

    if (!this.isChecking()) {
      void this.runProbe();
    }
  }

  private async runProbe(): Promise<void> {
    this.isChecking.set(true);

    try {
      const reachable = await this.performProbe();
      this.isReachable.set(reachable);

      if (reachable) {
        this.retryAttempt = 0;
        this.scheduleNext(this.healthyRecheckMs);
      } else {
        this.scheduleRetry();
      }
    } catch {
      this.isReachable.set(false);
      this.scheduleRetry();
    } finally {
      this.isChecking.set(false);
    }
  }

  private async performProbe(): Promise<boolean> {
    const abortController = new AbortController();
    const timeoutId = setTimeout(() => abortController.abort(), this.probeTimeoutMs);

    try {
      const response = await fetch(this.probeUrl, {
        method: 'GET',
        mode: 'no-cors',
        cache: 'no-store',
        signal: abortController.signal
      });

      if (response.type === 'opaque') {
        return true;
      }

      return response.status >= 200 && response.status < 400;
    } catch {
      return false;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  private scheduleRetry(): void {
    const intervalIndex = Math.min(this.retryAttempt, this.retryIntervalsMs.length - 1);
    const delay = this.retryIntervalsMs[intervalIndex];
    this.retryAttempt++;
    this.scheduleNext(delay);
  }

  private scheduleNext(delayMs: number): void {
    this.clearTimer();
    // The check under way ended after the page closed.
    if (this.destroyed) return;
    this.checkTimer = setTimeout(() => {
      this.checkTimer = null;
      void this.runProbe();
    }, delayMs);
  }

  private clearTimer(): void {
    if (this.checkTimer) {
      clearTimeout(this.checkTimer);
      this.checkTimer = null;
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.clearTimer();
  }
}
