import { Component, input } from '@angular/core';
import { FormField, type FieldTree } from '@angular/forms/signals';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { NumberFieldDirective } from '../number-field/number-field.directive';
import type { NumberOption } from '../../../core/widget/widget-options';

/** A number of the options dialog. Its limits are rules of the form (`numberRules`). */
@Component({
  selector: 'number-option',
  templateUrl: './number-option.component.html',
  imports: [FormField, NumberFieldDirective, MatFormFieldModule, MatInputModule]
})
export class NumberOptionComponent {
  public readonly option = input.required<NumberOption>();
  public readonly field = input.required<FieldTree<number | null>>();
}
