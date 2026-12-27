import { Component, OnInit, inject, DestroyRef, computed, ChangeDetectorRef } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { browserName, KIP_VERSION, osName } from '../../../../core/platform/platform.util';
import { LocalConfigService } from '../../../../core/config/local-config.service';
import { SignalKConnectionService, IEndpointStatus } from '../../../../core/signalk/signalk-connection.service';
import { DataService } from '../../../../core/data/data.service';
import { ConnectionStateMachine } from '../../../../core/signalk/connection-state-machine.service';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { MatIcon } from '@angular/material/icon';
import { InternetReachabilityService } from '../../../../core/signalk/internet-reachability.service';
import { SettingsSessionComponent } from './session/session.component';
import { SettingsSignalkTrafficComponent } from './traffic/traffic.component';
import { ThisDeviceSettingsComponent } from './this-device/this-device.component';

/**
 * Settings › Connectivity: the session on the server that serves KIP, the stream subscription
 * option, and real-time monitoring of connection status and data stream statistics.
 */
@Component({
  selector: 'settings-signalk',
  providers: [InternetReachabilityService],
  templateUrl: './signalk.component.html',
  styleUrls: ['./signalk.component.scss'],
  imports: [MatIcon, MatSlideToggle, SettingsSessionComponent, SettingsSignalkTrafficComponent, ThisDeviceSettingsComponent]
})

export class SettingsSignalkComponent implements OnInit {
  protected readonly versions = { kip: KIP_VERSION, browser: browserName(navigator), os: osName(navigator) };
  private readonly DataService = inject(DataService);
  private readonly signalKConnectionService = inject(SignalKConnectionService);
  private readonly internetReachability = inject(InternetReachabilityService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);

  private readonly localConfig = inject(LocalConfigService);
  protected readonly unsubscribeRemoteSources = this.localConfig.unsubscribeRemoteSources;
  /** The session actions need the server: they wait until it is back. */
  protected readonly serverLost = computed(() => this.DataService.dataStreamLost().lost);

  public endpointServiceStatus: IEndpointStatus = this.signalKConnectionService.serverServiceEndpoint$.getValue();
  protected readonly connectionStatus = toSignal(inject(ConnectionStateMachine).status$, { requireSync: true });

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

  ngOnInit(): void {
    // get Signal K connection status
    this.signalKConnectionService.serverServiceEndpoint$.pipe(
      takeUntilDestroyed(this.destroyRef)
    ).subscribe((status: IEndpointStatus) => {
      this.endpointServiceStatus = status;
      this.cdr.markForCheck();
    });
  }

  /**
   * Saves the subscription option; `SignalKSubscriptionService` applies it at once.
   */
  protected setUnsubscribeRemoteSources(unsubscribe: boolean): void {
    this.localConfig.setUnsubscribeRemoteSources(unsubscribe);
  }
}
