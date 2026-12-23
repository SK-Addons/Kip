import { importProvidersFrom, type EnvironmentProviders, type Provider } from '@angular/core';
import { MatBottomSheetModule } from '@angular/material/bottom-sheet';
import { MatDialogModule } from '@angular/material/dialog';
import { ConfigWriterService } from '../config/config-writer.service';
import { ConfigService } from '../config/config.service';
import { SettingsSyncService } from '../config/settings-sync.service';
import { ConfigurationUpgradeService } from '../config-upgrade/configuration-upgrade.service';
import { AisProcessingService } from '../services/ais-processing.service';
import { AppService } from '../services/app-service';
import { ApplicationDataApiClientService } from '../services/application-data-api-client.service';
import { DashboardHistorySeriesSyncService } from '../services/dashboard-history-series-sync.service';
import { DashboardService } from '../services/dashboard.service';
import { DataService } from '../services/data.service';
import { DatasetStreamService } from '../services/dataset-stream.service';
import { DialogService } from '../services/dialog.service';
import { DragStateService } from '../services/drag-state.service';
import { HistoryApiClientService } from '../services/history-api-client.service';
import { KipSeriesApiClientService } from '../services/kip-series-api-client.service';
import { NotificationOverlayService } from '../services/notification-overlay.service';
import { NotificationsService } from '../services/notifications.service';
import { PathDiscoveryService } from '../services/path-discovery.service';
import { RemoteDashboardsService } from '../services/remote-dashboards.service';
import { ShortcutsService } from '../services/shortcuts.service';
import { SidebarsService } from '../services/sidebars.service';
import { SignalKDeltaService } from '../services/signalk-delta.service';
import { SignalkRequestsService } from '../services/signalk-requests.service';
import { StorageService } from '../services/storage.service';
import { TimersService } from '../services/timers.service';
import { UnitsService } from '../services/units.service';
import { WidgetDatasetOrchestratorService } from '../services/widget-dataset-orchestrator.service';
import { WidgetEditService } from '../services/widget-edit.service';
import { SessionStartService } from './session-start.service';

/**
 * The services that belong to the user's session: what they hold was read, received or chosen for one user or
 * device. `SessionScopeService` creates them together, and they end together.
 *
 * Each one is declared `@Service({ autoProvided: false })` (or a `signalStore` without `providedIn`), so this list is
 * the only place that provides it: a service of the app that asks for one fails at once, instead of getting a second
 * copy of it.
 */
export const SESSION_SERVICES = [
  AisProcessingService,
  AppService,
  ApplicationDataApiClientService,
  ConfigService,
  ConfigurationUpgradeService,
  ConfigWriterService,
  DashboardHistorySeriesSyncService,
  DashboardService,
  DataService,
  DatasetStreamService,
  DragStateService,
  HistoryApiClientService,
  KipSeriesApiClientService,
  NotificationOverlayService,
  NotificationsService,
  PathDiscoveryService,
  RemoteDashboardsService,
  SessionStartService,
  SettingsSyncService,
  ShortcutsService,
  SidebarsService,
  SignalKDeltaService,
  SignalkRequestsService,
  StorageService,
  TimersService,
  UnitsService,
  WidgetDatasetOrchestratorService,
  WidgetEditService
];

/**
 * The dialogs and bottom sheets, provided again for the session: what they open injects from where they were
 * provided, so a dialog opened from the session finds the session's services. The app keeps its own, for the
 * dialogs of the startup and of the sign-in. The two share the list of what is open.
 *
 * They come from Material's modules, which bring the CDK dialog they are built on. Importing that one here would load
 * it twice in the dev server, once a browser has Material's files in its cache (NG0912): the session's dialogs would
 * then miss its services.
 */
const SESSION_DIALOGS = [importProvidersFrom(MatDialogModule, MatBottomSheetModule), DialogService];

/** Everything the session's injector provides. */
export const SESSION_PROVIDERS: (Provider | EnvironmentProviders)[] = [...SESSION_SERVICES, ...SESSION_DIALOGS];
