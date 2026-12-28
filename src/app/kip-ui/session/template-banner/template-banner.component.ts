import { Component, inject } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { ConfigService } from '../../../core/config/config.service';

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

  protected done(): void {
    void this.config.doneEditing();
  }
}
