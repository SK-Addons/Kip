import { inject } from '@angular/core';
import { CanMatchFn, Route, UrlSegment, Router, UrlTree } from '@angular/router';
import { ConfigService } from '../config/config.service';
import { SessionScopeService } from '../session/session-scope.service';

/**
 * Guard transparently redirects between standard dashboard route and split view route
 * based on the global freeboard shell enabled flag, and sends an address that leads nowhere to the first dashboard.
 */
export const splitShellGuard: CanMatchFn = (route: Route, segments: UrlSegment[]): boolean | UrlTree => {
  const router = inject(Router);
  // Guards run in the app's injector: the user's settings are in the session's. Without a session, nothing shows.
  const config = inject(SessionScopeService).injector()?.get(ConfigService);
  const target = config?.settings.splitShellEnabled() ? 'chartplotter' : 'dashboard';
  const [place, id] = segments.map(segment => segment.path);

  // '/', a page or a dashboard that does not exist: the first dashboard. While the user's configuration is not loaded,
  // any dashboard may exist: the address is kept for the next start.
  const index = Number(id);
  const count = config && config.status() !== 'loading' ? config.dashboards().length : Infinity;
  const exists = (place === 'dashboard' || place === 'chartplotter') && Number.isInteger(index) && index >= 0 && index < count;
  if (!exists) return router.createUrlTree([target, '0']);

  // The same dashboard, in the place the user chose.
  return place === target || router.createUrlTree([target, id]);
};
