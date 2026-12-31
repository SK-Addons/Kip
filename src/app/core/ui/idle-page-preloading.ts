import { inject, Service } from '@angular/core';
import type { PreloadingStrategy, Route } from '@angular/router';
import { EMPTY, from, lastValueFrom, type Observable } from 'rxjs';
import { IdleLoaderService, LoadOrder } from '../platform/idle-loader.service';

/** The `data` of a route whose page loads ahead, once KIP is idle. */
export const PRELOADED = { preload: true } as const;

/**
 * Loads the code of KIP's pages before the user opens them (`IdleLoaderService`), so that their first opening is as
 * quick as the next ones. Only the routes marked with `PRELOADED` load ahead, in their order. A page that could not be
 * loaded is asked again after the next change of page.
 *
 * @example provideRouter(routes, withPreloading(IdlePagePreloading))
 */
@Service()
export class IdlePagePreloading implements PreloadingStrategy {
  private readonly idle = inject(IdleLoaderService);

  public preload(route: Route, load: () => Observable<unknown>): Observable<unknown> {
    if (route.data?.['preload'] !== true) return EMPTY;
    return from(this.idle.load(() => lastValueFrom(load(), { defaultValue: null }), LoadOrder.Pages));
  }
}
