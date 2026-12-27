import { Component, computed, inject, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormField } from '@angular/forms/signals';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { browserName, KIP_VERSION, osName } from '../../../../core/platform/platform.util';
import { LocalConfigService } from '../../../../core/config/local-config.service';
import { liveForm } from '../../../../core/config/live-form';
import { SignalKConnectionService } from '../../../../core/signalk/signalk-connection.service';
import { DataService } from '../../../../core/data/data.service';
import { ConnectionStateMachine } from '../../../../core/signalk/connection-state-machine.service';
import { InternetReachabilityService } from '../../../../core/signalk/internet-reachability.service';
import { SettingsSectionComponent } from '../shared/settings-section/settings-section.component';
import { SettingsItemComponent } from '../shared/settings-item/settings-item.component';
import { SettingsWarningComponent } from '../../../shared/settings-warning/settings-warning.component';
import { SettingsSessionComponent } from './session/session.component';
import { SettingsSignalkTrafficComponent } from './traffic/traffic.component';
import { ThisDeviceSettingsComponent } from './this-device/this-device.component';

/**
 * Options › Connection: this device's name and Remote Control, how it is signed in to the Signal K server, the data it
 * receives, the network traffic of that data, and the versions of KIP and the server.
 */
@Component({
  selector: 'connection-tab',
  providers: [InternetReachabilityService],
  templateUrl: './connection-tab.component.html',
  styleUrl: './connection-tab.component.scss',
  imports: [
    FormField,
    MatSlideToggle,
    SettingsSectionComponent,
    SettingsItemComponent,
    SettingsWarningComponent,
    SettingsSessionComponent,
    SettingsSignalkTrafficComponent,
    ThisDeviceSettingsComponent
  ]
})
export class ConnectionTabComponent {
  /** The tab is shown. A tab once opened stays while the page is open: hidden, its traffic chart stops drawing. */
  public readonly active = input(true);

  private readonly localConfig = inject(LocalConfigService);
  private readonly internetReachability = inject(InternetReachabilityService);
  private readonly data = inject(DataService);

  protected readonly versions = { kip: KIP_VERSION, browser: browserName(navigator), os: osName(navigator) };
  /** The session actions need the server: they wait until it is back. */
  protected readonly serverLost = computed(() => this.data.dataStreamLost().lost);
  protected readonly endpoint = toSignal(inject(SignalKConnectionService).serverServiceEndpoint$, { requireSync: true });
  protected readonly connectionStatus = toSignal(inject(ConnectionStateMachine).status$, { requireSync: true });
  /** Receiving other vessels is this device's own choice; `SignalKSubscriptionService` applies it at once. */
  protected readonly form = liveForm(
    computed(() => ({ receiveOtherVessels: !this.localConfig.unsubscribeRemoteSources() })),
    ({ receiveOtherVessels }) => this.localConfig.setUnsubscribeRemoteSources(receiveOtherVessels === false)
  );

  protected readonly internetAvailabilityLabel = computed(() => {
    if (this.internetReachability.isChecking()) return 'Checking...';
    if (this.internetReachability.internetAvailable()) return 'Available';
    if (this.internetReachability.isReachable() === false) return 'Unavailable';
    return 'Unknown';
  });
}
