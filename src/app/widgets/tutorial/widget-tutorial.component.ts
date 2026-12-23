import { Component, inject, input } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { ConfigService } from '../../core/config/config.service';
import { DashboardService } from '../../core/dashboard/dashboard.service';
import { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import { ITheme } from '../../core/theme/theme.service';
import { RouterLink } from '@angular/router';
import { ToastService } from '../../core/ui/toast.service';

@Component({
    selector: 'widget-tutorial',
    templateUrl: './widget-tutorial.component.html',
    styleUrls: ['./widget-tutorial.component.scss'],
    imports: [ MatButton, RouterLink ],
})
export class WidgetTutorialComponent  {
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  public static readonly DEFAULT_CONFIG: IWidgetSvcConfig = {
    filterSelfPaths: true
  };

  protected dashboard = inject(DashboardService);
  private readonly config = inject(ConfigService);
  private readonly toast = inject(ToastService);

  public async loadDemoConfig(): Promise<void> {
    if (await this.config.loadDemo()) this.toast.show('Demo configuration loaded.', 3000, true, 'confirmation');
  }
}
