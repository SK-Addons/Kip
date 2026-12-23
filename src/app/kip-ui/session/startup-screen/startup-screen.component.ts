import { Component, inject } from '@angular/core';
import { AppNetworkInitService } from '../../../core/session/app-network-init.service';

/**
 * The startup spinner of index.html, with the step under way, while KIP runs without a session: another one starts, or
 * the startup sign-in waits. The spinner shows only if it lasts.
 */
@Component({
  selector: 'kip-startup-screen',
  templateUrl: './startup-screen.component.html',
  styleUrl: './startup-screen.component.scss'
})
export class StartupScreenComponent {
  protected readonly step = inject(AppNetworkInitService).startupStep;
}
