import { Component, computed, inject } from '@angular/core';
import type { FieldTree } from '@angular/forms/signals';
import { ConfigService } from '../../../../core/config/config.service';
import { liveForm } from '../../../../core/config/live-form';
import { UnitsService, type IUnitDefaults } from '../../../../core/data/units.service';
import { ChoiceSelectComponent } from '../../../../widget-kit/options/choice-select/choice-select.component';
import { unitChoices } from '../../../../widget-kit/options/choice-select/choices';
import { SettingsSectionComponent } from '../shared/settings-section/settings-section.component';
import { SettingsItemComponent } from '../shared/settings-item/settings-item.component';

/**
 * Options › Units: the default unit of each group. A choice applies and is saved at once.
 */
@Component({
  selector: 'units-tab',
  templateUrl: './units-tab.component.html',
  styleUrl: './units-tab.component.scss',
  imports: [ChoiceSelectComponent, SettingsSectionComponent, SettingsItemComponent]
})
export class UnitsTabComponent {
  private readonly config = inject(ConfigService);
  private readonly unitDefaults = this.config.settings.unitDefaults;

  /** The groups with a unit to choose, by name. Position has no single unit: its format is set per widget. */
  protected readonly groups = inject(UnitsService).getConversions()
    .filter(({ group, units }) => group !== 'Position' && units.length > 1)
    .map(group => ({ name: group.group, choices: unitChoices([group]) }))
    .sort((left, right) => left.name.localeCompare(right.name));
  /** One field per group listed, empty for a group without a default yet. */
  protected readonly form = liveForm<IUnitDefaults>(
    computed(() => Object.fromEntries(this.groups.map(({ name }) => [name, this.unitDefaults()[name] ?? '']))),
    changes => this.config.setSettings({ unitDefaults: { ...this.unitDefaults(), ...changes } as IUnitDefaults })
  );

  /** The field of a unit group. */
  protected fieldOf(group: string): FieldTree<string> {
    return (this.form as unknown as Record<string, FieldTree<string>>)[group];
  }
}
