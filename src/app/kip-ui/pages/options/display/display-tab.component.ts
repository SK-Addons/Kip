import { Component, computed, inject } from '@angular/core';
import { disabled, FormField } from '@angular/forms/signals';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { ConfigService } from '../../../../core/config/config.service';
import type { IKipSettings } from '../../../../core/config/config-settings';
import { liveForm } from '../../../../core/config/live-form';
import { SettingsSectionComponent } from '../shared/settings-section/settings-section.component';
import { SettingsItemComponent } from '../shared/settings-item/settings-item.component';
import { SettingsDependentComponent } from '../shared/settings-dependent/settings-dependent.component';
import { NightModeSettingsComponent } from './night-mode-settings/night-mode-settings.component';
import { WidgetsSettingsComponent } from './widgets-settings/widgets-settings.component';

const LIGHT_THEME_NAME = 'light-theme';

/** The settings of this tab as the user sees them: a theme to choose, switches said in the positive. */
interface IDisplayForm {
  theme: 'dark' | 'light';
  chartplotter: boolean;
  chartSide: 'left' | 'right';
  swipeDisabled: boolean;
  keepScreenOn: boolean;
  singleKeyShortcuts: boolean;
}

/** The settings each value of the form stands for. */
function settingsOf(changes: Partial<IDisplayForm>): Partial<IKipSettings> {
  const settings: Partial<IKipSettings> = {};
  if (changes.theme !== undefined) settings.themeName = changes.theme === 'light' ? LIGHT_THEME_NAME : '';
  if (changes.chartplotter !== undefined) settings.splitShellEnabled = changes.chartplotter;
  if (changes.chartSide !== undefined) settings.splitShellSide = changes.chartSide;
  if (changes.swipeDisabled !== undefined) settings.splitShellSwipeDisabled = changes.swipeDisabled;
  if (changes.keepScreenOn !== undefined) settings.wakeLockDisabled = !changes.keepScreenOn;
  if (changes.singleKeyShortcuts !== undefined) settings.singleKeyShortcuts = changes.singleKeyShortcuts;
  return settings;
}

/**
 * Options › Display: how KIP looks on this screen. The theme by day, night mode and its look, the widgets, the
 * chartplotter, the screen and the keyboard. Each change applies and is saved at once.
 */
@Component({
  selector: 'display-tab',
  templateUrl: './display-tab.component.html',
  imports: [
    FormField,
    MatButtonToggleGroup,
    MatButtonToggle,
    MatSlideToggle,
    SettingsSectionComponent,
    SettingsItemComponent,
    SettingsDependentComponent,
    NightModeSettingsComponent,
    WidgetsSettingsComponent
  ]
})
export class DisplayTabComponent {
  private readonly config = inject(ConfigService);
  private readonly settings = this.config.settings;

  protected readonly form = liveForm<IDisplayForm>(
    computed(() => ({
      theme: this.settings.themeName() === LIGHT_THEME_NAME ? 'light' : 'dark',
      chartplotter: this.settings.splitShellEnabled(),
      chartSide: this.settings.splitShellSide(),
      swipeDisabled: this.settings.splitShellSwipeDisabled(),
      keepScreenOn: !this.settings.wakeLockDisabled(),
      singleKeyShortcuts: this.settings.singleKeyShortcuts()
    })),
    changes => this.config.setSettings(settingsOf(changes)),
    path => {
      // The chart's settings wait for the chartplotter.
      disabled(path.chartSide, { when: ({ valueOf }) => !valueOf(path.chartplotter) });
      disabled(path.swipeDisabled, { when: ({ valueOf }) => !valueOf(path.chartplotter) });
    }
  );
}
