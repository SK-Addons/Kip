import { Component, computed, inject, resource } from '@angular/core';
import { disabled, FormField } from '@angular/forms/signals';
import { MatRadioButton, MatRadioGroup } from '@angular/material/radio';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { ConfigService } from '../../../../../core/config/config.service';
import { liveForm } from '../../../../../core/config/live-form';
import type { THistoryProviderChoice, WidgetTitleSize } from '../../../../../core/interfaces/app-settings.interfaces';
import { HistoryApiClientService, KIP_HISTORY_PROVIDER_ID } from '../../../../../core/history/history-api-client.service';
import { WidgetTitleComponent } from '../../../../../widget-kit/layout/widget-title/widget-title.component';
import { SettingsSectionComponent } from '../../shared/settings-section/settings-section.component';
import { SettingsItemComponent } from '../../shared/settings-item/settings-item.component';
import { SettingsDependentComponent } from '../../shared/settings-dependent/settings-dependent.component';
import { SettingsWarningComponent } from '../../../../shared/settings-warning/settings-warning.component';

interface IWidgetsForm {
  /** Null until the user chooses: no size is selected then. */
  titleSize: WidgetTitleSize | null;
  showHistory: boolean;
  historyProvider: THistoryProviderChoice;
}

/**
 * Options › Display › Widgets: the size of the widget titles, and the history charts of the widgets with where they
 * read history from. Each change applies and is saved at once.
 */
@Component({
  selector: 'widgets-settings',
  templateUrl: './widgets-settings.component.html',
  styleUrl: './widgets-settings.component.scss',
  imports: [
    FormField,
    MatRadioGroup,
    MatRadioButton,
    MatSlideToggle,
    WidgetTitleComponent,
    SettingsSectionComponent,
    SettingsItemComponent,
    SettingsDependentComponent,
    SettingsWarningComponent
  ]
})
export class WidgetsSettingsComponent {
  private readonly config = inject(ConfigService);
  private readonly settings = this.config.settings;
  private readonly historyApi = inject(HistoryApiClientService);
  private readonly providers = resource({ loader: () => this.historyApi.getProviders() });

  protected readonly titleSizes: { value: WidgetTitleSize; label: string }[] = [
    { value: 'small', label: 'Small' },
    { value: 'medium', label: 'Medium' },
    { value: 'large', label: 'Large' },
    { value: 'proportional', label: 'Proportional' }
  ];
  /** The KIP plugin is one of the server's History providers. Until the server answers, KIP is offered. */
  protected readonly kipHistoryAvailable = computed(() =>
    this.providers.isLoading() || (this.providers.value()?.includes(KIP_HISTORY_PROVIDER_ID) ?? false));
  protected readonly form = liveForm<IWidgetsForm>(
    computed(() => ({
      titleSize: this.settings.widgetTitleSize() ?? null,
      showHistory: !this.settings.widgetHistoryDisabled(),
      historyProvider: this.settings.historyProvider()
    })),
    changes => this.config.setSettings({
      ...(changes.titleSize ? { widgetTitleSize: changes.titleSize } : {}),
      ...(changes.showHistory !== undefined ? { widgetHistoryDisabled: !changes.showHistory } : {}),
      ...(changes.historyProvider !== undefined ? { historyProvider: changes.historyProvider } : {})
    }),
    // Where history comes from is the setting of the history charts: it waits for them.
    path => disabled(path.historyProvider, { when: ({ valueOf }) => !valueOf(path.showHistory) })
  );
}
