import { Component, computed, inject, OnDestroy, signal } from '@angular/core';
import { FormField } from '@angular/forms/signals';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { MatSlider, MatSliderThumb } from '@angular/material/slider';
import { ConfigService } from '../../../../../core/config/config.service';
import { MIN_NIGHT_MODE_BRIGHTNESS } from '../../../../../core/config/config-settings';
import { liveForm } from '../../../../../core/config/live-form';
import { ThemeService } from '../../../../../core/theme/theme.service';
import { autoNightModeCheck } from '../../../../../core/theme/auto-night-mode';
import { SettingsSectionComponent } from '../../shared/settings-section/settings-section.component';
import { SettingsItemComponent } from '../../shared/settings-item/settings-item.component';
import { SettingsDependentComponent } from '../../shared/settings-dependent/settings-dependent.component';
import { SettingsWarningComponent } from '../../../../shared/settings-warning/settings-warning.component';

interface INightModeForm {
  look: 'red' | 'dimmed';
  followSun: boolean;
}

/**
 * Options › Display › Night mode: how night mode looks, red only or dimmed to a brightness, and whether KIP follows
 * the sun. Each change applies and is saved at once; turning Follow the sun on first checks that sun data can arrive,
 * and stays on while it checks.
 */
@Component({
  selector: 'night-mode-settings',
  templateUrl: './night-mode-settings.component.html',
  styleUrl: './night-mode-settings.component.scss',
  imports: [
    FormField,
    MatButtonToggleGroup,
    MatButtonToggle,
    MatSlideToggle,
    MatSlider,
    MatSliderThumb,
    SettingsSectionComponent,
    SettingsItemComponent,
    SettingsDependentComponent,
    SettingsWarningComponent
  ]
})
export class NightModeSettingsComponent implements OnDestroy {
  private readonly config = inject(ConfigService);
  private readonly theme = inject(ThemeService);
  private readonly checkAutoNightMode = autoNightModeCheck();
  /** Follow the sun turned on, while its requirement is checked. */
  private readonly checking = signal(false);
  private checkRun = 0;

  protected readonly settings = this.config.settings;
  protected readonly minBrightness = MIN_NIGHT_MODE_BRIGHTNESS;
  protected readonly hasSunData = this.theme.hasDayNightSource;
  protected readonly form = liveForm<INightModeForm>(
    computed(() => ({
      look: this.settings.redNightMode() ? 'red' : 'dimmed',
      followSun: this.settings.autoNightMode() || this.checking()
    })),
    changes => {
      if (changes.look !== undefined) this.config.setSettings({ redNightMode: changes.look === 'red' });
      if (changes.followSun !== undefined) this.setFollowSun(changes.followSun);
    }
  );

  ngOnDestroy(): void {
    this.endPreview(); // a drag cut by leaving the page
  }

  /** While the slider moves: the brightness shows, in day mode too. */
  protected previewBrightness(value: number): void {
    this.theme.brightnessPreview.set(value);
  }

  /** Once the slider is let go (by pointer, or a key): saved, and the preview ends. */
  protected saveBrightness(value: number): void {
    this.config.setSettings({ nightModeBrightness: value });
    this.endPreview();
  }

  /** The saved brightness applies again. A drag that ends where it began, or is cut, fires no change. */
  protected endPreview(): void {
    this.theme.brightnessPreview.set(null);
  }

  /** Turning it off applies at once; turning it on first checks that sun data can arrive. */
  private setFollowSun(on: boolean): void {
    const run = ++this.checkRun;
    if (!on) {
      this.checking.set(false);
      this.config.setSettings({ autoNightMode: false });
      return;
    }
    this.checking.set(true);
    void this.checkAutoNightMode(() => run === this.checkRun).then(ready => {
      if (run !== this.checkRun) return;
      if (ready) this.config.setSettings({ autoNightMode: true });
      this.checking.set(false);
    });
  }
}
