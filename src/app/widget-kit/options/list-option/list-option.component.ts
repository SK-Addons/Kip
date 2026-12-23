import { Component, computed, input } from '@angular/core';
import type { FieldTree } from '@angular/forms/signals';
import { MatIconButton, MatMiniFabButton } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { UUID } from '../../../core/utils/uuid.util';
import type { ListItem, ListOption, PathSettings } from '../../../core/widget/widget-options';
import { fieldOf } from '../option-kinds';
import { PathOptionComponent } from '../path-option/path-option.component';
import type { PathChoice } from '../path-option/path-rules';
import { WidgetOptionComponent } from '../widget-option/widget-option.component';

/**
 * A list of items that the user adds, orders and deletes, in the options dialog: a card per item, made of the controls
 * of its options and of its path. The form's schema holds its rules (`listRules`).
 *
 * @example <list-option [option]="option" [field]="form.controls" [choice]="choice()" />
 */
@Component({
  selector: 'list-option',
  templateUrl: './list-option.component.html',
  styleUrl: './list-option.component.scss',
  imports: [MatCardModule, MatIconButton, MatIconModule, MatMiniFabButton, PathOptionComponent, WidgetOptionComponent]
})
export class ListOptionComponent {
  public readonly option = input.required<ListOption>();
  public readonly field = input.required<FieldTree<ListItem[]>>();
  /** Which paths the user may choose. */
  public readonly choice = input.required<PathChoice>();

  protected readonly items = computed(() => {
    const fields = this.field();
    return fields().value().map((item, index) => ({
      id: item.id,
      entries: this.option().options.map(option => {
        const field = fieldOf(fields[index], option);
        return option.kind === 'path'
          ? { kind: 'path' as const, field: field as FieldTree<PathSettings>, spec: option.spec(item) }
          : { kind: 'option' as const, field, option };
      })
    }));
  });

  protected add(): void {
    const item: ListItem = { ...structuredClone(this.option().newItem), id: UUID.create() };
    this.field()().value.update(items => [...items, item]);
  }

  protected remove(index: number): void {
    this.field()().value.update(items => items.filter((_item, at) => at !== index));
  }

  /** Moves an item one place, up (-1) or down (1). */
  protected move(index: number, by: -1 | 1): void {
    this.field()().value.update(items => {
      const moved = [...items];
      [moved[index], moved[index + by]] = [moved[index + by], moved[index]];
      return moved;
    });
  }
}
