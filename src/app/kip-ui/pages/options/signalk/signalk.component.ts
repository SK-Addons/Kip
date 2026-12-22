import { ElementRef, Component, OnInit, OnDestroy, AfterViewInit, viewChild, inject, DestroyRef, computed, ChangeDetectorRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AppService } from '../../../../core/services/app-service';
import { AppLifecycleService } from '../../../../core/services/app-lifecycle.service';
import { LocalConfigService } from '../../../../core/config/local-config.service';
import { SignalKConnectionService, IEndpointStatus } from '../../../../core/services/signalk-connection.service';
import { IDeltaUpdate, DataService } from '../../../../core/services/data.service';
import { SignalKDeltaService, IStreamStatus } from '../../../../core/services/signalk-delta.service';
import { AuthenticationService } from '../../../../core/session/authentication.service';
import { MatCheckbox } from '@angular/material/checkbox';
import Chart from 'chart.js/auto';
import 'chartjs-adapter-date-fns';
import { InternetReachabilityService } from '../../../../core/services/internet-reachability.service';
import { SettingsSessionComponent, sessionView } from './session/session.component';

/**
 * Settings › Connectivity: the session on the server that serves KIP, the stream subscription
 * option, and real-time monitoring of connection status and data stream statistics.
 */
@Component({
  selector: 'settings-signalk',
  templateUrl: './signalk.component.html',
  styleUrls: ['./signalk.component.scss'],
  imports: [MatCheckbox, SettingsSessionComponent]
})

export class SettingsSignalkComponent implements OnInit, AfterViewInit, OnDestroy {
  private readonly lifecycle = inject(AppLifecycleService);
  protected readonly app = inject(AppService);
  private readonly DataService = inject(DataService);
  private readonly signalKConnectionService = inject(SignalKConnectionService);
  private readonly deltaService = inject(SignalKDeltaService);
  private readonly internetReachability = inject(InternetReachabilityService);
  private readonly auth = inject(AuthenticationService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);


  protected readonly activityGraph = viewChild<ElementRef<HTMLCanvasElement>>('activityGraph');

  private readonly localConfig = inject(LocalConfigService);
  protected readonly unsubscribeRemoteSources = this.localConfig.unsubscribeRemoteSources();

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


  /** Session, for the status line: the Session block's title and access level. */
  protected readonly sessionLine = computed(() => {
    const { title, chip } = sessionView(this.auth.session(), false);
    return chip ? `${title} (${chip.label})` : title;
  });

  private _chart: Chart | null = null;
  private textColor = ''; // Store the computed text color for chart styling

  ngOnInit(): void {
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
   * Saves the subscription option and restarts KIP: the WebSocket subscription is set when it connects.
   */
  protected setUnsubscribeRemoteSources(unsubscribe: boolean): void {
    this.localConfig.setUnsubscribeRemoteSources(unsubscribe);
    this.lifecycle.reloadApp();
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

  ngOnDestroy() {
    this._chart?.destroy();
  }
}
