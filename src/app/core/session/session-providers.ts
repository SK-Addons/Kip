import { importProvidersFrom, type EnvironmentProviders, type Provider } from '@angular/core';
import { MatBottomSheetModule } from '@angular/material/bottom-sheet';
import { MatDialogModule } from '@angular/material/dialog';
import { ConfigWriterService } from '../config/config-writer.service';
import { ConfigService } from '../config/config.service';
import { SettingsSyncService } from '../config/settings-sync.service';
import { ConfigurationUpgradeService } from '../config/upgrade/configuration-upgrade.service';
import { AisProcessingService } from '../data/ais-processing.service';
import { ThemeService } from '../theme/theme.service';
import { ApplicationDataApiClientService } from '../config/application-data-api-client.service';
import { DashboardHistorySeriesSyncService } from '../history/dashboard-history-series-sync.service';
import { DashboardService } from '../dashboard/dashboard.service';
import { DataService } from '../data/data.service';
import { DatasetStreamService } from '../history/dataset-stream.service';
import { DialogService } from '../ui/dialog.service';
import { DragStateService } from '../dashboard/drag-state.service';
import { HistoryApiClientService } from '../history/history-api-client.service';
import { KipSeriesApiClientService } from '../history/kip-series-api-client.service';
import { EmergenciesService } from '../notifications/emergencies.service';
import { NotificationOverlayService } from '../notifications/notification-overlay.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PathDiscoveryService } from '../data/path-discovery.service';
import { RemoteDashboardsService } from '../dashboard/remote-dashboards.service';
import { RemoteDisplaysService } from '../dashboard/remote-displays.service';
import { ShortcutsService } from '../input/shortcuts.service';
import { SidebarsService } from '../ui/sidebars.service';
import { SignalKDeltaService } from '../signalk/signalk-delta.service';
import { SignalkRequestsService } from '../signalk/signalk-requests.service';
import { SignalKTrafficService } from '../signalk/signalk-traffic.service';
import { TimersService } from '../data/timers.service';
import { UnitsService } from '../data/units.service';
import { WidgetDatasetOrchestratorService } from '../history/widget-dataset-orchestrator.service';
import { WidgetHistorySeriesService } from '../history/widget-history-series.service';
import { WidgetEditService } from '../dashboard/widget-edit.service';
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
  ThemeService,
  ApplicationDataApiClientService,
  ConfigService,
  ConfigurationUpgradeService,
  ConfigWriterService,
  DashboardHistorySeriesSyncService,
  DashboardService,
  DataService,
  DatasetStreamService,
  DragStateService,
  EmergenciesService,
  HistoryApiClientService,
  KipSeriesApiClientService,
  NotificationOverlayService,
  NotificationsService,
  PathDiscoveryService,
  RemoteDashboardsService,
  RemoteDisplaysService,
  SessionStartService,
  SettingsSyncService,
  ShortcutsService,
  SidebarsService,
  SignalKDeltaService,
  SignalkRequestsService,
  SignalKTrafficService,
  TimersService,
  UnitsService,
  WidgetDatasetOrchestratorService,
  WidgetEditService,
  WidgetHistorySeriesService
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
