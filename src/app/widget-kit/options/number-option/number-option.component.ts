import { Component, computed, input } from '@angular/core';
import { FormField, type FieldTree } from '@angular/forms/signals';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { NumberFieldDirective } from '../number-field/number-field.directive';
import type { NumberOption } from '../../../core/widget/widget-options';

/**
 * A number of the options dialog. Its limits are rules of the form (`numberRules`); without a hint of its own, it shows
 * them under the field.
 */
@Component({
  selector: 'number-option',
  templateUrl: './number-option.component.html',
  imports: [FormField, NumberFieldDirective, MatFormFieldModule, MatInputModule]
})
export class NumberOptionComponent {
  public readonly option = input.required<NumberOption>();
  public readonly field = input.required<FieldTree<number | null>>();

  protected readonly hint = computed(() => {
    const state = this.field()();
    return this.option().hint ?? limitsOf(state.min?.(), state.max?.());
  });
}

function limitsOf(from: number | undefined, to: number | undefined): string | undefined {
  if (from !== undefined && to !== undefined) return `From ${from} to ${to}`;
  if (from !== undefined) return `At least ${from}`;
  if (to !== undefined) return `At most ${to}`;
  return undefined;
}
