import { Component, input } from '@angular/core';
import { FormField, type FieldTree } from '@angular/forms/signals';
import { MatCheckboxModule } from '@angular/material/checkbox';
import type { ToggleOption } from '../../../core/widget/widget-options';

/** An on/off option of the options dialog. */
@Component({
  selector: 'toggle-option',
  templateUrl: './toggle-option.component.html',
  imports: [FormField, MatCheckboxModule]
})
export class ToggleOptionComponent {
  public readonly option = input.required<ToggleOption>();
  public readonly field = input.required<FieldTree<boolean>>();
}
