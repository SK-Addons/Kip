import { Component, input } from '@angular/core';
import { FormField, type FieldTree } from '@angular/forms/signals';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import type { ToggleOption } from '../../../core/widget/widget-options';

/** An on/off option of the options dialog: a switch, its label filling the row. */
@Component({
  selector: 'toggle-option',
  templateUrl: './toggle-option.component.html',
  styleUrl: './toggle-option.component.scss',
  imports: [FormField, MatSlideToggleModule]
})
export class ToggleOptionComponent {
  public readonly option = input.required<ToggleOption>();
  public readonly field = input.required<FieldTree<boolean>>();
}
