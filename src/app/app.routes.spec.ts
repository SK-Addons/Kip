import { Component, EnvironmentInjector, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { Router, Route, RouterOutlet, provideRouter } from '@angular/router';
import { routes } from './app.routes';
import { ConfigService } from './core/config/config.service';
import { SessionScopeService } from './core/session/session-scope.service';
import { fakeConfigService, IFakeConfigService } from '../test-helpers/config.test-helper';

@Component({
  selector: 'test-route-target',
  template: ''
})
class TestRouteTargetComponent {}

@Component({
  selector: 'test-router-host',
  imports: [RouterOutlet],
  template: '<router-outlet />'
})
class TestRouterHostComponent {}

describe('app.routes split-shell integration', () => {
  let router: Router;
  let config: IFakeConfigService;

  beforeEach(async () => {
    const testRoutes: Route[] = routes.map((route) => {
      if (route.path === 'dashboard/:id') {
        return { ...route, component: TestRouteTargetComponent };
      }

      if (route.path === 'chartplotter/:id') {
        return { ...route, loadComponent: () => Promise.resolve(TestRouteTargetComponent) };
      }

      if (route.path === '**') {
        return { ...route, component: TestRouteTargetComponent };
      }

      return route;
    });

    config = fakeConfigService({ splitShellEnabled: false });
    await TestBed.configureTestingModule({
      imports: [TestRouterHostComponent],
      providers: [
        provideRouter(testRoutes),
        { provide: ConfigService, useValue: config },
        { provide: SessionScopeService, useFactory: () => { const session = inject(EnvironmentInjector); return { injector: () => session }; } }
      ]
    }).compileComponents();

    router = TestBed.inject(Router);
    const fixture = TestBed.createComponent(TestRouterHostComponent);
    fixture.detectChanges();
  });

  it('routes root URL through wildcard + guard to /chartplotter/0 when split-shell is enabled', async () => {
    config.setSettings({ splitShellEnabled: true });

    await router.navigateByUrl('/');

    expect(router.url).toBe('/chartplotter/0');
  });

  it('routes /chartplotter without id to /dashboard/0 when split-shell is disabled', async () => {
    config.setSettings({ splitShellEnabled: false });

    await router.navigateByUrl('/chartplotter');

    expect(router.url).toBe('/dashboard/0');
  });

  it('routes /dashboard/:id to /chartplotter/:id when split-shell is enabled', async () => {
    config.setSettings({ splitShellEnabled: true });

    await router.navigateByUrl('/dashboard/7');

    expect(router.url).toBe('/chartplotter/7');
  });
});

describe('app.routes preloading', () => {
  it('loads ahead every page of the menus, and not the Chartplotter, which few use', () => {
    const preloaded = routes.filter(route => route.data?.['preload']).map(route => route.path);

    expect(preloaded).toEqual(['settings', 'options/:tab', 'remote', 'help', 'data']);
  });
});
