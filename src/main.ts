import { enableProdMode, importProvidersFrom, provideAppInitializer, provideCheckNoChangesConfig, provideZonelessChangeDetection, inject, Injector } from '@angular/core';
import { routes } from './app/app.routes';
import { environment } from './environments/environment';
import { AppComponent } from './app/app.component';
import { MAT_RIPPLE_GLOBAL_OPTIONS } from '@angular/material/core';
import { MAT_TOOLTIP_DEFAULT_OPTIONS } from '@angular/material/tooltip';
import { withHashLocation, provideRouter } from '@angular/router';
import { StorageService } from './app/core/services/storage.service';
import { provideMarkdown } from 'ngx-markdown';
import { TimersService } from './app/core/services/timers.service';
import { NotificationsService } from './app/core/services/notifications.service';
import { UnitsService } from './app/core/services/units.service';
import { DashboardService } from './app/core/services/dashboard.service';
import { DatasetStreamService } from './app/core/services/dataset-stream.service';
import { SignalKDeltaService } from './app/core/services/signalk-delta.service';
import { SignalKConnectionService } from './app/core/services/signalk-connection.service';
import { DataService } from './app/core/services/data.service';
import { AuthenticationService } from './app/core/session/authentication.service';
import { MAT_FORM_FIELD_DEFAULT_OPTIONS } from '@angular/material/form-field';
import { MAT_DIALOG_DEFAULT_OPTIONS, MatDialogConfig } from '@angular/material/dialog';
import { MAT_BOTTOM_SHEET_DEFAULT_OPTIONS } from '@angular/material/bottom-sheet';
import { BrowserModule, DomSanitizer, bootstrapApplication } from '@angular/platform-browser';
import { MatIconRegistry } from '@angular/material/icon';
import { AppNetworkInitService } from './app/core/services/app-initNetwork.service';
import { ConnectionStateMachine } from './app/core/services/connection-state-machine.service';
import { AuthenticationInterceptor } from './app/core/session/authentication-interceptor';
import { HTTP_INTERCEPTORS, withInterceptorsFromDi, provideHttpClient } from '@angular/common/http';
import { OverlayContainer } from '@angular/cdk/overlay';
import { AppOverlayContainer } from './app/core/utils/app-overlay-container';
import { RouterOverlayNavigationService } from './app/core/services/router-overlay-navigation.service';
import { SettingsSyncService } from './app/core/config/settings-sync.service';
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
import annotationPlugin from 'chartjs-plugin-annotation';
import ChartStreaming from '@aziham/chartjs-plugin-streaming';

if (environment.production) {
  enableProdMode();
}

// Register Chart.js building blocks and plugins once at startup, before any chart instance is created.
Chart.register(
  annotationPlugin,
  ChartStreaming,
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
    DataService,
    SignalKConnectionService,
    SignalKDeltaService,
    ConnectionStateMachine,
    DatasetStreamService,
    DashboardService,
    UnitsService,
    AppNetworkInitService,
    NotificationsService,
    TimersService,
    StorageService,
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
    /**
     * Bootstrap function that starts network, authentication and storage service
     * and gets the configuration from Signal K before app.component is started.
     *
     * This is needed to ensure that the app has the configuration
     * before it starts.
     *
     * app.component then starts all other services.
     *
     * @param {AppNetworkInitService} AppNetworkInitService instance
     * @return {*} Promise once AppNetworkInitService is done; never settles when KIP restarts
     */
    provideAppInitializer(async () => {
      const appNetInitSvc = inject(AppNetworkInitService);
      const injector = inject(Injector);
      // KIP restarts (reload, SSO provider): hold Angular's start, so no app service is created
      // and nothing reads or writes a configuration on a page that is going away.
      if (await appNetInitSvc.initNetworkServices() === 'restart') await new Promise<never>(() => undefined);
      // The configuration is read: the sounds and the screen start with the user's settings.
      injector.get(SettingsSyncService);
    }),
    // Ensure overlays (dialogs/bottom sheets) close on route navigation,
    // including standard routerLink clicks from overlay content.
    provideAppInitializer(() => {
      inject(RouterOverlayNavigationService);
    }),
  ],
});
