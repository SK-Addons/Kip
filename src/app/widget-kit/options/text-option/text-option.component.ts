import { Component, input } from '@angular/core';
import { FormField, type FieldTree } from '@angular/forms/signals';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import type { TextOption } from '../../../core/widget/widget-options';

/** A line of text of the options dialog. */
@Component({
  selector: 'text-option',
  templateUrl: './text-option.component.html',
  imports: [FormField, MatFormFieldModule, MatInputModule]
})
export class TextOptionComponent {
  public readonly option = input.required<TextOption>();
  public readonly field = input.required<FieldTree<string>>();
}
