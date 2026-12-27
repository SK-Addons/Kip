import { Component, computed, inject } from '@angular/core';
import { FormField, type FieldTree } from '@angular/forms/signals';
import { MatOption } from '@angular/material/core';
import { MatSelect } from '@angular/material/select';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { KeyValuePipe } from '@angular/common';
import { ConfigService } from '../../../../core/config/config.service';
import { liveForm } from '../../../../core/config/live-form';
import { UnitsService, type IUnit, type IUnitDefaults } from '../../../../core/data/units.service';
import { SettingsSectionComponent } from '../shared/settings-section/settings-section.component';
import { SettingsItemComponent } from '../shared/settings-item/settings-item.component';

/**
 * Options › Units: the default unit of each group. A choice applies and is saved at once.
 */
@Component({
  selector: 'units-tab',
  templateUrl: './units-tab.component.html',
  styleUrl: './units-tab.component.scss',
  imports: [FormField, MatFormField, MatLabel, MatSelect, MatOption, KeyValuePipe, SettingsSectionComponent, SettingsItemComponent]
})
export class UnitsTabComponent {
  private readonly config = inject(ConfigService);
  private readonly unitDefaults = this.config.settings.unitDefaults;

  /** The units of each group. Position has no single unit: its format is set per widget. */
  protected readonly groupUnits: Record<string, IUnit[]> = Object.fromEntries(
    inject(UnitsService).getConversions()
      .filter(({ group }) => group !== 'Position')
      .map(({ group, units }) => [group, [...units]])
  );
  /** One field per group listed, empty for a group without a default yet. */
  protected readonly form = liveForm<IUnitDefaults>(
    computed(() => Object.fromEntries(Object.keys(this.groupUnits).map(group => [group, this.unitDefaults()[group] ?? '']))),
    changes => this.config.setSettings({ unitDefaults: { ...this.unitDefaults(), ...changes } as IUnitDefaults })
  );

  /** The field of a unit group. */
  protected fieldOf(group: string): FieldTree<string> {
    return (this.form as unknown as Record<string, FieldTree<string>>)[group];
  }
}
