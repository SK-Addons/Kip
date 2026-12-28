import { Component, inject, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { ConfigService } from '../../../core/config/config.service';
import { ToastService } from '../../../core/ui/toast.service';

/**
 * The template mode's banner (CF-A1), above every page while the admin edits a template: what KIP shows, and Done to
 * get the profile back.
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
  /** Done is under way: it waits for the template's changes and the profile. */
  protected readonly leaving = signal(false);

  protected async done(): Promise<void> {
    this.leaving.set(true);
    try {
      const found = await this.config.doneEditing();
      if (found && found.kind !== 'loaded') this.toast.show('Your profile could not be loaded. The template is still shown. Select Done to try again.', 0, false, 'problem');
    } finally {
      this.leaving.set(false);
    }
  }
}
