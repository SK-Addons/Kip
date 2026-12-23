import { createEnvironmentInjector, EnvironmentInjector, inject, Service, signal } from '@angular/core';
import type { TStartupOutcome } from '../services/app-initNetwork.service';
import { SESSION_PROVIDERS } from './session-providers';
import { SessionStartService } from './session-start.service';

/**
 * Owns the user's session: an injector of its own, under the app's, that creates the session's services
 * (`SESSION_PROVIDERS`). `AppComponent` shows the session from it, so pages, widgets and dialogs inject the session's
 * services as any other.
 *
 * Code outside the session (a route guard) goes through `injector()`, and keeps nothing of what it gets there.
 *
 * @example const config = inject(SessionScopeService).injector()?.get(ConfigService);
 */
@Service()
export class SessionScopeService {
  private readonly app = inject(EnvironmentInjector);
  private readonly _injector = signal<EnvironmentInjector | null>(null);
  /** The session's injector; null before the session starts. */
  public readonly injector = this._injector.asReadonly();

  /**
   * Creates the session and starts it.
   *
   * @returns 'restart' when KIP restarts: the page is going away. Else 'start'.
   * @example if (await sessionScope.start() === 'restart') holdTheApp();
   */
  public start(): Promise<TStartupOutcome> {
    const session = createEnvironmentInjector(SESSION_PROVIDERS, this.app, 'KIP session');
    this._injector.set(session);
    return session.get(SessionStartService).start();
  }
}
