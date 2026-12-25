import { Component, computed, inject, input } from '@angular/core';
import { FormField, type FieldTree } from '@angular/forms/signals';
import { ThemeService } from '../../../core/theme/theme.service';
import type { ColorOption } from '../../../core/widget/widget-options';
import { ColorSwatchesComponent } from './color-swatches.component';

/** One of the theme's colours, in the options dialog: its swatches, the name of the one chosen in the title. */
@Component({
  selector: 'color-option',
  templateUrl: './color-option.component.html',
  styleUrl: './color-option.component.scss',
  imports: [ColorSwatchesComponent, FormField]
})
export class ColorOptionComponent {
  public readonly option = input.required<ColorOption>();
  public readonly field = input.required<FieldTree<string>>();
  protected readonly colors = inject(ThemeService).configurableThemeColors;
  protected readonly chosenName = computed(() => {
    const value = this.field()().value();
    return this.colors.find(color => color.value === value)?.label ?? value;
  });
}
