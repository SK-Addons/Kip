import { computed, inject, Service } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { skip } from 'rxjs';
import { LocalConfigService } from '../config/local-config.service';
import { ConnectionStateMachine } from './connection-state-machine.service';

/** What the WebSocket receives: this vessel only, or every context (other vessels, AIS, DSC…). */
export type TSignalKSubscription = 'self' | 'all';

/**
 * What KIP receives from Signal K, and the one place that changes it. `SignalKDeltaService` opens the WebSocket with
 * this subscription (`?subscribe=`), which keeps one listener per display on the server; `DataService` drops what
 * KIP no longer receives. A change opens the WebSocket again, which is not a lost connection.
 *
 * @example inject(SignalKSubscriptionService).subscription() // 'all'
 */
@Service()
export class SignalKSubscriptionService {
  private readonly localConfig = inject(LocalConfigService);
  private readonly connection = inject(ConnectionStateMachine);

  /** The subscription of the WebSocket, from this display's setting. */
  public readonly subscription = computed<TSignalKSubscription>(() => this.localConfig.unsubscribeRemoteSources() ? 'self' : 'all');

  constructor() {
    // Opens the WebSocket again with the new subscription; without a connection, the next one uses it.
    toObservable(this.subscription)
      .pipe(skip(1), takeUntilDestroyed())
      .subscribe(() => this.connection.startWebSocketConnection());
  }
}
