import { Component, inject } from '@angular/core';
import { ConfigService } from '../../../../core/config/config.service';
import { UnitsService, IUnit } from '../../../../core/services/units.service';
import { MatOption } from '@angular/material/core';
import { MatSelect } from '@angular/material/select';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { KeyValuePipe } from '@angular/common';

/**
 * Settings › Units: the default unit of each group. A choice applies and is saved at once.
 */
@Component({
    selector: 'settings-units',
    templateUrl: './units.component.html',
    styleUrls: ['./units.component.scss'],
    imports: [MatFormField, MatLabel, MatSelect, MatOption, KeyValuePipe]
})
export class SettingsUnitsComponent {
  private readonly config = inject(ConfigService);
  protected readonly unitDefaults = this.config.settings.unitDefaults;
  /** The units of each group. Position has no single unit: its format is set per widget. */
  protected readonly groupUnits: Record<string, IUnit[]> = Object.fromEntries(
    inject(UnitsService).getConversions()
      .filter(({ group }) => group !== 'Position')
      .map(({ group, units }) => [group, [...units]])
  );

  /**
   * Makes a unit the default of its group, and saves it.
   *
   * @param group The unit group, such as `Speed`.
   * @param measure The unit chosen.
   */
  protected choose(group: string, measure: string): void {
    this.config.setSettings({ unitDefaults: { ...this.unitDefaults(), [group]: measure } });
  }
}
