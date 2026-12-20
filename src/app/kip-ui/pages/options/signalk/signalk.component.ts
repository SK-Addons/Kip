import { ElementRef, Component, OnInit, OnDestroy, AfterViewInit, viewChild, inject, DestroyRef, computed, ChangeDetectorRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AppService } from '../../../../core/services/app-service';
import { ToastService } from '../../../../core/services/toast.service';
import { SettingsService } from '../../../../core/services/settings.service';
import { IConnectionConfig } from "../../../../core/interfaces/app-settings.interfaces";
import { SignalKConnectionService, IEndpointStatus } from '../../../../core/services/signalk-connection.service';
import { IDeltaUpdate, DataService } from '../../../../core/services/data.service';
import { SignalKDeltaService, IStreamStatus } from '../../../../core/services/signalk-delta.service';
import { AuthenticationService, IAuthorizationToken } from '../../../../core/services/authentication.service';
import { ConnectionStateMachine } from '../../../../core/services/connection-state-machine.service';
import { ModalUserCredentialComponent } from '../../../shared/modal-user-credential/modal-user-credential.component';
import { compare } from 'compare-versions';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatButton } from '@angular/material/button';
import { MatTooltip } from '@angular/material/tooltip';
import { MatSlideToggle, MatSlideToggleChange } from '@angular/material/slide-toggle';
import { FormsModule } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import Chart from 'chart.js/auto';
import 'chartjs-adapter-date-fns';
import { InternetReachabilityService } from '../../../../core/services/internet-reachability.service';



/**
 * Signal K settings component for the connection to the server that serves KIP.
 * Handles authentication settings, the stream subscription option, and
 * real-time monitoring of connection status and data stream statistics.
 */
@Component({
  selector: 'settings-signalk',
  templateUrl: './signalk.component.html',
  styleUrls: ['./signalk.component.scss'],
  imports: [
    FormsModule,
    MatCheckbox,
    MatSlideToggle,
    MatTooltip,
    MatButton
  ]
})

export class SettingsSignalkComponent implements OnInit, AfterViewInit, OnDestroy {
  private readonly dialog = inject(MatDialog);
  private readonly settings = inject(SettingsService);
  protected readonly app = inject(AppService);
  protected readonly toast = inject(ToastService);
  private readonly DataService = inject(DataService);
  private readonly signalKConnectionService = inject(SignalKConnectionService);
  private readonly deltaService = inject(SignalKDeltaService);
  private readonly connectionStateMachine = inject(ConnectionStateMachine);
  private readonly internetReachability = inject(InternetReachabilityService);
  protected readonly auth = inject(AuthenticationService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);


  protected readonly activityGraph = viewChild<ElementRef<HTMLCanvasElement>>('activityGraph');

  public connectionConfig: IConnectionConfig = this.settings.getConnectionConfig();

  public authToken: IAuthorizationToken | null = null;

  public endpointServiceStatus: IEndpointStatus = this.signalKConnectionService.serverServiceEndpoint$.getValue();
  public streamStatus: IStreamStatus = this.deltaService.streamEndpoint$.getValue();

  protected readonly internetAvailabilityLabel = computed(() => {
    if (this.internetReachability.isChecking()) {
      return 'Checking...';
    }

    if (this.internetReachability.internetAvailable()) {
      return 'Available';
    }

    if (this.internetReachability.isReachable() === false) {
      return 'Unavailable';
    }

    return 'Unknown';
  });


  private _chart: Chart | null = null;
  private textColor = ''; // Store the computed text color for chart styling

  ngOnInit(): void {
    // get Signal K connection configuration
    this.connectionConfig = this.settings.getConnectionConfig();

    // get authentication token status
    this.auth.authToken$.pipe(
      takeUntilDestroyed(this.destroyRef)
    ).subscribe((token: IAuthorizationToken | null) => {
      if (token) {
        this.authToken = token;
      } else {
        this.authToken = null;
      }
      this.cdr.markForCheck();
    });

    // get Signal K connection status
    this.signalKConnectionService.getServiceEndpointStatusAsO().pipe(
      takeUntilDestroyed(this.destroyRef)
    ).subscribe((status: IEndpointStatus) => {
      this.endpointServiceStatus = status;
      this.cdr.markForCheck();
    });

    // get Delta Service WebSocket stream status
    this.deltaService.getDataStreamStatusAsO().pipe(
      takeUntilDestroyed(this.destroyRef)
    ).subscribe((status: IStreamStatus): void => {
      this.streamStatus = status;
      this.cdr.markForCheck();
    });
  }

  ngAfterViewInit(): void {
    const graph = this.activityGraph();
    if (!graph) {
      return;
    }

    this.textColor = window.getComputedStyle(graph.nativeElement).color;
    this._chart?.destroy();
    this.startChart();

    // Get real-time WebSocket Delta update statistics for chart
    this.DataService.getSignalkDeltaUpdateStatistics().pipe(
      takeUntilDestroyed(this.destroyRef)
    ).subscribe((update: IDeltaUpdate) => {
      if (!this._chart) {
        return;
      }
      this._chart.data.datasets[0].data.push({ x: update.timestamp, y: update.value });
      if (this._chart.data.datasets[0].data.length > 10) {
        this._chart.data.datasets[0].data.shift();
      }
      this._chart?.update("none");
    });
  }

  /**
   * Opens the user credential modal dialog for authentication.
   * @param errorMsg Optional error message to display in the modal
   */
  public openUserCredentialModal(errorMsg?: string | null): void {
    const dialogRef = this.dialog.open(ModalUserCredentialComponent, {
      data: {
        user: this.connectionConfig.loginName,
        password: this.connectionConfig.loginPassword,
        error: errorMsg
      }
    });

    dialogRef.afterClosed().pipe(
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(data => {
      if (!data) { return } // User clicked cancel
      this.connectionConfig.loginName = data.user;
      this.connectionConfig.loginPassword = data.password;
      this.cdr.markForCheck();
      this.applySettings();
    });
  }

  /**
   * Saves the connection settings and restarts KIP: APP_INITIALIZER reconnects and signs in with them.
   */
  public applySettings(): void {
    if (this.connectionConfig.useSharedConfig && (!this.connectionConfig.loginName || !this.connectionConfig.loginPassword)) {
      this.openUserCredentialModal("Credentials required");
      return;
    }

    this.settings.setConnectionConfig(this.connectionConfig);
    this.connectionStateMachine.shutdown('Configuration changed - restarting app');

    // A user session token has no use once KIP stops signing in to the server.
    if (this.authToken && !this.connectionConfig.useSharedConfig && !this.authToken.isDeviceAccessToken) {
      this.auth.deleteToken();
    }

    // Skip during unit tests to avoid breaking the test runner
    if (!(window as { __KIP_TEST__?: boolean }).__KIP_TEST__) {
      location.reload();
    }
  }

  /**
   * Initializes the Chart.js line chart for displaying WebSocket delta statistics.
   * Creates a time-series chart showing data update frequency over time.
   */
  private startChart() {
    const graph = this.activityGraph();
    const context = graph?.nativeElement.getContext('2d');
    if (!context) {
      return;
    }

    this._chart = new Chart(context, {
      type: 'line',
      data: {
        datasets: [
          {
            data: [],
            fill: true,
            borderColor: this.textColor
          },
        ]
      },
      options: {
        maintainAspectRatio: false,
        animation: false,
        parsing: false,
        scales: {
          x: {
            type: "time",
            display: true,
            time: {
              unit: "minute",
              minUnit: "second",
              round: "second",
              displayFormats: {
                // eslint-disable-next-line no-useless-escape
                hour: `k:mm\''`,
                // eslint-disable-next-line no-useless-escape
                minute: `mm\''`,
                second: `mm ss"`,
                millisecond: "SSS"
              }
            },
            position: 'bottom',
            ticks: {
              display: false,
            },
            grid: {
              display: true
            }
          },
          y: {
            beginAtZero: true,
            type: 'linear',
            position: 'right',
            title: {
              text: "Delta / Sec",
              display: true
            }
          }
        },
        plugins: {
          legend: {
            display: false,
            labels: {
              color: this.textColor,
            }
          }
        }
      }
    });
  }

  /**
   * Handles the shared configuration toggle change event.
   * Validates Signal K server version compatibility and opens credential modal.
   */
  public useSharedConfigToggleClick(e: MatSlideToggleChange): void {
    if (e.checked) {
      const version = this.signalKConnectionService.serverVersion$.getValue();
      if (!version || !compare(version, '1.46.2', ">=")) {
        this.toast.show("Configuration sharing requires Signal K version 1.46.2 or better", 0, false, 'issue');
        this.connectionConfig.useSharedConfig = false;
        return;
      }
      this.openUserCredentialModal();
    }
  };

  ngOnDestroy() {
    this._chart?.destroy();
  }
}
