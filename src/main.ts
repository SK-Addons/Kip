import { enableProdMode, importProvidersFrom, provideAppInitializer, provideCheckNoChangesConfig, provideZonelessChangeDetection, inject } from '@angular/core';
import { routes } from './app/app.routes';
import { environment } from './environments/environment';
import { AppComponent } from './app/app.component';
import { MAT_RIPPLE_GLOBAL_OPTIONS } from '@angular/material/core';
import { MAT_TOOLTIP_DEFAULT_OPTIONS } from '@angular/material/tooltip';
import { withHashLocation, provideRouter } from '@angular/router';
import { provideMarkdown } from 'ngx-markdown';
import { SignalKConnectionService } from './app/core/signalk/signalk-connection.service';
import { AuthenticationService } from './app/core/session/authentication.service';
import { MAT_FORM_FIELD_DEFAULT_OPTIONS } from '@angular/material/form-field';
import { MAT_DIALOG_DEFAULT_OPTIONS, MatDialogConfig } from '@angular/material/dialog';
import { MAT_BOTTOM_SHEET_DEFAULT_OPTIONS } from '@angular/material/bottom-sheet';
import { BrowserModule, DomSanitizer, bootstrapApplication } from '@angular/platform-browser';
import { MatIconRegistry } from '@angular/material/icon';
import { AppNetworkInitService } from './app/core/session/app-network-init.service';
import { ConnectionStateMachine } from './app/core/signalk/connection-state-machine.service';
import { AuthenticationInterceptor } from './app/core/session/authentication-interceptor';
import { HTTP_INTERCEPTORS, withInterceptorsFromDi, provideHttpClient } from '@angular/common/http';
import { OverlayContainer } from '@angular/cdk/overlay';
import { AppOverlayContainer } from './app/core/ui/app-overlay-container';
import { RouterOverlayNavigationService } from './app/core/ui/router-overlay-navigation.service';
import { SessionScopeService } from './app/core/session/session-scope.service';
import {
  Chart,
  CategoryScale,
  Filler,
  Legend,
  LineController,
  LineElement,
  LinearScale,
  PointElement,
  SubTitle,
  TimeScale,
  Title,
  Tooltip,
} from 'chart.js';
import { browserName, KIP_VERSION, osName } from './app/core/platform/platform.util';
import { WIDGET_DEFINITIONS } from './app/core/widget/widget-definition';
import { WIDGET_REGISTRY } from './app/widgets/widget-registry';
import { registerChartPlugins } from './app/widget-kit/charts/chart-plugins';

console.log(`[KIP] Version ${KIP_VERSION}, ${browserName(navigator)}, ${osName(navigator)}`);

if (environment.production) {
  enableProdMode();
}

// Register Chart.js building blocks and plugins once at startup, before any chart instance is created.
registerChartPlugins();
Chart.register(
  CategoryScale,
  Filler,
  Legend,
  LineController,
  LineElement,
  LinearScale,
  PointElement,
  SubTitle,
  TimeScale,
  Title,
  Tooltip,
);

bootstrapApplication(AppComponent, {
  providers: [
    provideZonelessChangeDetection(),
    provideCheckNoChangesConfig({ exhaustive: true, interval: 500 }),
    importProvidersFrom(BrowserModule),
    // Imports Interceptor that capture http requests and inserts authorization
    // Token automatically in every httpClient outbound calls.
    // NOTE: it does not work for WebSockets. Only http/REST calls
    {
      provide: HTTP_INTERCEPTORS,
      useClass: AuthenticationInterceptor,
      multi: true,
    },
    // MatDialog App wide default config. These options replace Material's defaults: they start from them, or the
    // dialogs lose their role, and the focus no longer returns to what opened them.
    {
      provide: MAT_DIALOG_DEFAULT_OPTIONS,
      useValue: {
        ...new MatDialogConfig(),
        closeOnNavigation: false, // the close requests close a dialog: see ShortcutsService
        hasBackdrop: true,
        disableClose: false,
        autoFocus: "first-tabbable",
        delayFocusTrap: true,
        backdropClass: "dialogBackdrop"
      },
    },
    // Bottom sheets (widget and dashboard menus, Data Inspector details): the dialogs' darker backdrop,
    // so the sheet stands out from the page under it.
    {
      provide: MAT_BOTTOM_SHEET_DEFAULT_OPTIONS,
      useValue: { backdropClass: "dialogBackdrop" },
    },
    {
      provide: MAT_FORM_FIELD_DEFAULT_OPTIONS,
      useValue: {
        subscriptSizing: "dynamic",
      },
    },
    {
      provide: MAT_TOOLTIP_DEFAULT_OPTIONS,
      useValue: {
        showDelay: 1500,
        hideDelay: 0
      },
    },
    // No wave from the place of a click: the hover and pressed tints of Material stay
    {
      provide: MAT_RIPPLE_GLOBAL_OPTIONS,
      useValue: { disabled: true },
    },
    AuthenticationService,
    SignalKConnectionService,
    ConnectionStateMachine,
    { provide: WIDGET_DEFINITIONS, useValue: WIDGET_REGISTRY },
    provideMarkdown(),
    provideHttpClient(withInterceptorsFromDi()),
    provideRouter(routes, withHashLocation()),
    // Ensure CDK Overlay container is created inside the application root so
    // overlays share the same stacking context as the app elements (sidenavs, etc.)
    {
      provide: OverlayContainer,
      useClass: AppOverlayContainer,
    },
    // KIP's own SVG icons, registered once for the app's lifetime.
    provideAppInitializer(() => {
      inject(MatIconRegistry).addSvgIconSet(inject(DomSanitizer).bypassSecurityTrustResourceUrl('assets/svg/icons.svg'));
    }),
    // KIP's startup, under the startup spinner: the app's part (connection, session check), then the sign-in when
    // needed and the session's part (configuration, first start, datasets, live data).
    provideAppInitializer(async () => {
      const appNetInitSvc = inject(AppNetworkInitService);
      const sessionScope = inject(SessionScopeService);
      try {
        await appNetInitSvc.initNetworkServices();
        if (await sessionScope.start() !== 'leaving') return;
      } catch (error) {
        appNetInitSvc.startupFailed(error);
      }
      // The page leaves for the SSO provider, or nothing can open: hold Angular's start, so nothing reads or writes a
      // configuration.
      await new Promise<never>(() => undefined);
    }),
    // Ensure overlays (dialogs/bottom sheets) close on route navigation,
    // including standard routerLink clicks from overlay content.
    provideAppInitializer(() => {
      inject(RouterOverlayNavigationService);
    }),
  ],
});
