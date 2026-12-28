import { Component, inject, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { Router } from '@angular/router';
import { ConfigService } from '../../../core/config/config.service';
import { DashboardService } from '../../../core/dashboard/dashboard.service';
import { ToastService } from '../../../core/ui/toast.service';

/**
 * The template mode's banner (CF-A1), above every page while the admin edits a template: what KIP shows, and Done to
 * get the profile back, on Options › Configurations › Templates, where the edit started.
 */
@Component({
  selector: 'kip-template-banner',
  templateUrl: './template-banner.component.html',
  styleUrl: './template-banner.component.scss',
  imports: [MatButton, MatIcon]
})
export class TemplateBannerComponent {
  protected readonly config = inject(ConfigService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly dashboard = inject(DashboardService);
  /** Done is under way: it waits for the template's changes and the profile. */
  protected readonly leaving = signal(false);

  protected async done(): Promise<void> {
    this.leaving.set(true);
    try {
      const found = await this.config.doneEditing({ opensFirst: false });
      if (found?.kind === 'loaded') {
        // The profile's dashboards start again at the first one, as after any change of the whole configuration.
        this.dashboard.activeDashboard.set(0);
        await this.router.navigate(['/options', 'configurations'], { queryParams: { view: 'templates' } });
      } else if (found) {
        this.toast.show('Your profile could not be loaded. The template is still shown. Select Done to try again.', 0, false, 'problem');
      }
    } finally {
      this.leaving.set(false);
    }
  }
}
