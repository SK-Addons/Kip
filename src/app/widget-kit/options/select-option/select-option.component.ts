import { Component, input } from '@angular/core';
import { FormField, type FieldTree } from '@angular/forms/signals';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import type { SelectOption } from '../../../core/widget/widget-options';

/** One value of a list, in the options dialog. */
@Component({
  selector: 'select-option',
  templateUrl: './select-option.component.html',
  imports: [FormField, MatFormFieldModule, MatSelectModule]
})
export class SelectOptionComponent {
  public readonly option = input.required<SelectOption>();
  public readonly field = input.required<FieldTree<string | boolean>>();
}
