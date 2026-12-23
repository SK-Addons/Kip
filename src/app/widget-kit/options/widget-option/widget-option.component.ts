import { NgComponentOutlet } from '@angular/common';
import { Component, computed, input } from '@angular/core';
import type { FieldTree } from '@angular/forms/signals';
import type { WidgetOption } from '../../../core/widget/widget-options';
import { OPTION_KINDS } from '../option-kinds';

/**
 * An option of a widget in the options dialog, with the control of its kind.
 *
 * @example <widget-option [option]="option" [field]="fieldOf(option)" />
 */
@Component({
  selector: 'widget-option',
  templateUrl: './widget-option.component.html',
  styleUrl: './widget-option.component.scss',
  imports: [NgComponentOutlet],
  host: { '[class.options-grid-span2]': 'option().wide' }
})
export class WidgetOptionComponent {
  public readonly option = input.required<WidgetOption>();
  public readonly field = input.required<FieldTree<unknown>>();

  protected readonly control = computed(() => OPTION_KINDS[this.option().kind].control);
  protected readonly inputs = computed(() => ({ option: this.option(), field: this.field() }));
}
