import { Component, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { Router } from '@angular/router';
import { TileLargeIconComponent } from '../../shared/tile-large-icon/tile-large-icon.component';
import { MatDividerModule } from "@angular/material/divider";
import { AppService } from '../../../core/display/app-service';
import { AuthenticationService } from '../../../core/session/authentication.service';
import { DashboardService } from '../../../core/dashboard/dashboard.service';
import { DashboardsEditorComponent } from "../../dashboard/dashboards-editor/dashboards-editor.component";
import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { toSignal } from '@angular/core/rxjs-interop';

@Component({
  selector: 'settings',
  imports: [MatIconModule, MatButtonModule, TileLargeIconComponent, MatDividerModule, DashboardsEditorComponent, DashboardsEditorComponent],
  templateUrl: './settings.component.html',
  styleUrl: './settings.component.scss'
})
export class SettingsComponent {
  private readonly _router = inject(Router);
  private readonly _dashboard = inject(DashboardService);
  protected readonly app = inject(AppService);
  /** Remote Control is only for a session that may change data: without it, the page has nothing to offer (D16). */
  protected readonly canWrite = inject(AuthenticationService).canWrite;
  private readonly _responsive = inject(BreakpointObserver);
  private readonly _isPhonePortrait = toSignal(this._responsive.observe(Breakpoints.HandsetPortrait), { initialValue: { matches: false, breakpoints: {} } });
  private readonly _isPhoneLandscape = toSignal(this._responsive.observe(Breakpoints.HandsetLandscape), { initialValue: { matches: false, breakpoints: {} } });
  protected isPhonePortrait = computed(() => this._isPhonePortrait()?.matches ?? false);
  protected isPhoneLandscape = computed(() => this._isPhoneLandscape()?.matches ?? false);

  protected closePage() {
    this._dashboard.navigateToActive();
  }

  protected onActionItem(action: string): void {
    switch (action) {
      case 'help':
      this._router.navigate(['/help']);
        break;
      case 'datainspector':
        this._router.navigate(['/data']);
        break;
      case 'remotecontrol':
        this._router.navigate(['/remote']);
        break;
      case 'options':
        this._router.navigate(['/options']);
        break;
      default:
        break;
    }
  }
}
