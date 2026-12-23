import { Component, computed, inject, input } from '@angular/core';
import { FormField, type FieldTree } from '@angular/forms/signals';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { UnitsService } from '../../../core/data/units.service';
import type { UnitOption } from '../../../core/widget/widget-options';

/** The display unit of a widget's values, in the options dialog. */
@Component({
  selector: 'unit-option',
  templateUrl: './unit-option.component.html',
  imports: [FormField, MatFormFieldModule, MatSelectModule]
})
export class UnitOptionComponent {
  private readonly units = inject(UnitsService);

  public readonly option = input.required<UnitOption>();
  public readonly field = input.required<FieldTree<string>>();

  protected readonly groups = computed(() => this.units.getConversions()
    .filter(({ group }) => !this.option().group || group === this.option().group));
}
