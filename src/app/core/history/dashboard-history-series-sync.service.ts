import { DestroyRef, effect, inject, Service, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DashboardService } from '../dashboard/dashboard.service';
import { widgetsOf } from '../dashboard/dashboard-widgets.util';
import type { IWidget } from '../interfaces/widgets-interface';
import type { IKipSeriesDefinition } from '../contracts/kip-series-contract';
import { KipSeriesApiClientService } from './kip-series-api-client.service';
import { seriesForWidget } from './widget-series.util';
import { ConnectionStateMachine } from '../signalk/connection-state-machine.service';
import { SignalKConnectionService } from '../signalk/signalk-connection.service';
import { ConfigService } from '../config/config.service';
import { WidgetService } from '../widget/widget.service';
import { AuthenticationService } from '../session/authentication.service';

@Service({ autoProvided: false })
export class DashboardHistorySeriesSyncService {
  private readonly dashboard = inject(DashboardService);
  private readonly kipSeries = inject(KipSeriesApiClientService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly connection = inject(SignalKConnectionService);
  private readonly widgetService = inject(WidgetService);
  private readonly config = inject(ConfigService);
  private readonly auth = inject(AuthenticationService);

  /** The live connection to the server dropped, and is not back. */
  private readonly connectionLoss = inject(ConnectionStateMachine).dataStreamLost;

  private readonly serverEndpoint = toSignal(this.connection.serverServiceEndpoint$, {
    initialValue: null
  });

  private readonly RECONCILE_DEBOUNCE_MS = 750;
  private reconcileTimer: number | null = null;
  private lastSubmittedSignature: string | null = null;
  private pendingSignature: string | null = null;
  private pendingSeries: IKipSeriesDefinition[] = [];
  /** Counts the lost connections. */
  private losses = 0;
  /** Changes to send the series again. */
  private readonly resend = signal(0);

  constructor() {
    effect(() => {
      const endpoint = this.serverEndpoint();
      const dashboards = this.dashboard.dashboards();
      this.resend();

      // Nothing can be sent. Once the connection is back, series the plugin did not get are sent again.
      if (this.connectionLoss().lost) {
        this.losses++;
        this.cancelReconcile();
        return;
      }

      // Dashboards that still have to be upgraded give no series, and the plugin deletes the missing ones.
      if (this.config.status() === 'upgrade-required') {
        return;
      }

      // A template being edited records no history (CF-A1): the profile's series stay as they are until it is back.
      if (this.config.editing()) {
        this.cancelReconcile();
        return;
      }

      if (!endpoint?.httpServiceUrl) {
        return;
      }

      // The plugin refuses series changes from a session that may not change data (read only, or not
      // signed in); a display with such a session records nothing (#1067).
      if (!this.auth.canWrite() || this.kipSeries.recordingOff()) {
        return;
      }

      try {
        const desiredSeries = dashboards
          .flatMap(dashboard => widgetsOf(dashboard.configuration))
          .flatMap(widget => this.resolveSeriesForWidget(widget))
          .sort((left, right) => left.seriesId.localeCompare(right.seriesId));
        this.scheduleReconcile(desiredSeries);
      } catch (error) {
        console.error('[DashboardHistorySeriesSyncService] Error extracting series from dashboards:', error);
      }
    });

    this.destroyRef.onDestroy(() => this.cancelReconcile());
  }

  private cancelReconcile(): void {
    if (this.reconcileTimer !== null) clearTimeout(this.reconcileTimer);
    this.reconcileTimer = null;
    this.pendingSignature = null;
  }

  private scheduleReconcile(seriesDefinitions: IKipSeriesDefinition[]): void {
    const signature = JSON.stringify(seriesDefinitions);
    // A change that was waiting is replaced, or cancelled when this is back to what the plugin has.
    this.cancelReconcile();
    if (signature === this.lastSubmittedSignature) return;

    this.pendingSeries = seriesDefinitions;
    this.pendingSignature = signature;

    this.reconcileTimer = window.setTimeout(() => {
      void this.flushReconcile();
    }, this.RECONCILE_DEBOUNCE_MS);
  }

  private async flushReconcile(): Promise<void> {
    if (!this.pendingSignature) {
      return;
    }

    const nextSignature = this.pendingSignature;
    const nextSeries = this.pendingSeries;
    const losses = this.losses;
    this.pendingSignature = null;
    this.reconcileTimer = null;
    // Set before the answer: a change back to the previous set while this one is sent is sent too.
    this.lastSubmittedSignature = nextSignature;

    try {
      // reconcileSeries gives null on failure; it does not throw.
      if (await this.kipSeries.reconcileSeries(nextSeries)) return;
      console.warn('[DashboardHistorySeriesSyncService] Reconcile did not complete; the next change or reconnection sends the series again');
    } catch (error) {
      console.error('[DashboardHistorySeriesSyncService] Reconcile failed:', error);
    }
    if (this.lastSubmittedSignature !== nextSignature) return;
    this.lastSubmittedSignature = null;
    // The connection was lost and came back before this failure was known.
    if (losses !== this.losses) this.resend.update(count => count + 1);
  }

  /**
   * The history series KIP records for a widget (`seriesForWidget()`), with the definition of its type.
   *
   * @param widget The widget, with its config.
   * @returns The series; empty when there is nothing to record.
   * @example const series = sync.resolveSeriesForWidget(widget);
   */
  public resolveSeriesForWidget(widget: IWidget | null | undefined): IKipSeriesDefinition[] {
    if (!widget?.type) return [];
    return seriesForWidget(widget, this.widgetService.getDefinition(widget.type));
  }
}
