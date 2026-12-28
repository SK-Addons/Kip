import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { map } from 'rxjs';
import { MatTab, MatTabContent, MatTabGroup } from '@angular/material/tabs';
import { PageHeaderComponent } from '../../../shared/page-header/page-header.component';
import { PageContentDirective } from '../../../shared/page-content/page-content.directive';
import { DisplayTabComponent } from '../display/display-tab.component';
import { UnitsTabComponent } from '../units/units-tab.component';
import { NotificationsTabComponent } from '../notifications/notifications-tab.component';
import { ConnectionTabComponent } from '../connection/connection-tab.component';
import { ConfigService } from '../../../../core/config/config.service';
import { ConfigurationsTabComponent } from '../configurations/configurations-tab.component';
import { OPTIONS_TABS } from './options-tabs';

/**
 * The Options page: one tab per subject. The address names the tab shown (`#/options/units`), so a reload opens the
 * same one; choosing a tab changes the address in place, without a new step in the browser's history. A tab's
 * content is created the first time the tab opens, then kept: what the user typed in a tab is still there when they
 * come back to it.
 */
@Component({
  selector: 'options-page',
  templateUrl: './options-page.component.html',
  styleUrl: './options-page.component.scss',
  imports: [
    PageHeaderComponent,
    PageContentDirective,
    MatTabGroup,
    MatTab,
    MatTabContent,
    DisplayTabComponent,
    UnitsTabComponent,
    NotificationsTabComponent,
    ConnectionTabComponent,
    ConfigurationsTabComponent
  ]
})
export class OptionsPageComponent {
  private readonly router = inject(Router);
  private readonly config = inject(ConfigService);
  private readonly tabKey = toSignal(inject(ActivatedRoute).paramMap.pipe(map(params => params.get('tab'))), { requireSync: true });

  protected readonly pageTitle = 'Options';
  private readonly canSave = computed(() => this.config.access().canSave);
  /** A session that cannot save has no Configurations tab (D16), unless its address opens it: it then says why. */
  protected readonly tabs = computed(() =>
    OPTIONS_TABS.filter(tab => tab.key !== 'configurations' || this.canSave() || this.tabKey() === 'configurations'));
  /** The tab the address names; `optionsTabGuard` lets no other key through. */
  protected readonly selectedIndex = computed(() => Math.max(0, this.tabs().findIndex(tab => tab.key === this.tabKey())));

  /**
   * Shows the tab chosen by changing the address in place. The group also says so when the address moved it: that
   * address stays as it is, with what it asks of the tab (`?view=templates`).
   */
  protected select(index: number): void {
    const key = this.tabs()[index].key;
    if (key !== this.tabKey()) void this.router.navigate(['/options', key], { replaceUrl: true });
  }
}
