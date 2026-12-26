import { NgComponentOutlet } from '@angular/common';
import { Component, computed, input } from '@angular/core';
import type { FieldTree } from '@angular/forms/signals';
import type { WidgetOption } from '../../../core/widget/widget-options';
import { controlOf, takesFullRow } from '../option-kinds';

/**
 * An option of a widget in the options dialog, with the control of its kind. Disabled (`enabledWhen`, its group's), the
 * texts of its control that Material does not draw are greyed with it.
 *
 * @example <widget-option [option]="option" [field]="fieldOf(option)" />
 */
@Component({
  selector: 'widget-option',
  templateUrl: './widget-option.component.html',
  styleUrl: './widget-option.component.scss',
  imports: [NgComponentOutlet],
  host: {
    '[class.full-row]': 'fullRow()',
    '[class.switch-row]': 'fullRow() && option().kind === \'toggle\'',
    '[class.disabled]': 'field()().disabled()'
  }
})
export class WidgetOptionComponent {
  public readonly option = input.required<WidgetOption>();
  public readonly field = input.required<FieldTree<unknown>>();

  protected readonly control = computed(() => controlOf(this.option()));
  protected readonly fullRow = computed(() => takesFullRow(this.option()));
  protected readonly inputs = computed(() => (this.option().kind === 'own' ? { field: this.field() } : { option: this.option(), field: this.field() }));
}
