import { Component, computed, inject, input } from '@angular/core';
import type { FieldTree } from '@angular/forms/signals';
import { UnitsService } from '../../../core/data/units.service';
import type { UnitOption } from '../../../core/widget/widget-options';
import { ChoiceSelectComponent } from '../choice-select/choice-select.component';
import { unitChoices } from '../choice-select/choices';

/** The display unit of a widget's values, in the options dialog. */
@Component({
  selector: 'unit-option',
  templateUrl: './unit-option.component.html',
  imports: [ChoiceSelectComponent]
})
export class UnitOptionComponent {
  private readonly units = inject(UnitsService);

  public readonly option = input.required<UnitOption>();
  public readonly field = input.required<FieldTree<string>>();

  protected readonly groups = computed(() => unitChoices(
    this.units.getConversions().filter(({ group }) => !this.option().group || group === this.option().group), this.field()().value()
  ));
}
