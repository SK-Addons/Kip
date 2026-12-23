import { Component, inject, input } from '@angular/core';
import { FormField, type FieldTree } from '@angular/forms/signals';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { ThemeService } from '../../../core/theme/theme.service';
import { ColorLabelComponent } from '../color-label/color-label.component';
import type { ColorOption } from '../../../core/widget/widget-options';

/** One of the theme's colours, in the options dialog. */
@Component({
  selector: 'color-option',
  templateUrl: './color-option.component.html',
  imports: [FormField, MatFormFieldModule, MatSelectModule, ColorLabelComponent]
})
export class ColorOptionComponent {
  public readonly option = input.required<ColorOption>();
  public readonly field = input.required<FieldTree<string>>();
  protected readonly colors = inject(ThemeService).configurableThemeColors;
}
