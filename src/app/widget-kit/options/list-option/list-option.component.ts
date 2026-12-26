import { CdkDrag, CdkDropList, moveItemInArray } from '@angular/cdk/drag-drop';
import { Component, computed, DestroyRef, inject, input, model } from '@angular/core';
import type { FieldTree } from '@angular/forms/signals';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatIconModule } from '@angular/material/icon';
import type { MatSnackBarRef } from '@angular/material/snack-bar';
import { DragStateService } from '../../../core/dashboard/drag-state.service';
import { DRAG_START_DELAY, DragHoldDirective } from '../../../core/input/drag-hold.directive';
import { ToastService } from '../../../core/ui/toast.service';
import { UUID } from '../../../core/utils/uuid.util';
import type { ListItem, ListOption, PathSettings } from '../../../core/widget/widget-options';
import { OptionsGridComponent } from '../layout/options-grid/options-grid.component';
import { ErrorLabelComponent } from '../layout/error-label/error-label.component';
import { fieldOf } from '../option-kinds';
import { PathOptionComponent } from '../path-option/path-option.component';
import type { PathChoice } from '../path-option/path-rules';
import { WidgetOptionComponent } from '../widget-option/widget-option.component';

let nextId = 0;

/**
 * A list of items that the user adds, orders and deletes, in the options dialog: a Material accordion, one panel per item
 * (a Material Symbol for what it is, its name over a summary) that opens on its settings, one at a time. All closed, a
 * panel is dragged to reorder; the open one's action row moves it and deletes it, with an Undo. The form's schema holds
 * its rules (`listRules`).
 *
 * @example <list-option [option]="option" [field]="form.controls" [choice]="choice()" [(openId)]="open" />
 */
@Component({
  selector: 'list-option',
  templateUrl: './list-option.component.html',
  styleUrl: './list-option.component.scss',
  imports: [CdkDrag, CdkDropList, DragHoldDirective, ErrorLabelComponent, MatButton, MatExpansionModule, MatIconButton, MatIconModule, OptionsGridComponent, PathOptionComponent, WidgetOptionComponent]
})
export class ListOptionComponent {
  private readonly drag = inject(DragStateService);
  private readonly toast = inject(ToastService);

  public readonly option = input.required<ListOption>();
  public readonly field = input.required<FieldTree<ListItem[]>>();
  /** Which paths the user may choose. */
  public readonly choice = input.required<PathChoice>();
  /** The id of the item open, if any. The form opens the first item with an error on Save. */
  public readonly openId = model<string | null>(null);

  private undo?: MatSnackBarRef<unknown>;
  private dragging = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.undo?.dismiss();
      // A drag that the dialog ends ends no drag of the CDK.
      if (this.dragging) this.setDragging(false);
    });
  }

  protected readonly hintId = `list-option-hint-${nextId++}`;
  protected readonly dragStartDelay = DRAG_START_DELAY;
  protected readonly hint = computed(() => this.openId()
    ? 'Use the arrows to move it, or close it to drag.'
    : `Tap a ${this.option().itemLabel} to set it up. Press and drag to reorder.`);

  protected readonly items = computed(() => {
    const fields = this.field();
    const option = this.option();
    return fields().value().map((item, index) => {
      const state = fields[index]();
      const row = option.row(item);
      const invalid = state.invalid();
      return {
        id: item.id, row, invalid,
        open: item.id === this.openId(),
        title: row.title || `New ${option.itemLabel}`,
        // What is missing, instead of what it is.
        summary: invalid ? [...new Set(state.errorSummary().map(error => error.message))].join(' ') : row.summary,
        entries: option.options.map(entry => {
          const field = fieldOf(fields[index], entry);
          return entry.kind === 'path'
            ? { kind: 'path' as const, field: field as FieldTree<PathSettings>, spec: entry.spec(item) }
            : { kind: 'option' as const, field, option: entry };
        })
      };
    });
  });

  /** A panel closed by the user, or by the accordion when another opens. */
  protected closed(id: string): void {
    if (this.openId() === id) this.openId.set(null);
  }

  /** A new item, open on its settings. */
  protected add(): void {
    const item: ListItem = { ...structuredClone(this.option().newItem), id: UUID.create() };
    this.field()().value.update(items => [...items, item]);
    this.openId.set(item.id);
  }

  /** Deletes an item at once; the toast's Undo puts it back in its place, while the dialog is open. */
  protected remove(index: number): void {
    const deleted = this.field()().value()[index];
    const title = this.items()[index].title;
    this.field()().value.update(items => items.filter((_item, at) => at !== index));
    this.openId.set(null);
    this.undo?.dismiss();
    this.undo = this.toast.show(`${title} deleted`, 4000, true, 'message', 'Undo');
    this.undo.onAction().subscribe(() => this.field()().value.update(items => [...items.slice(0, index), deleted, ...items.slice(index)]));
  }

  /** Moves an item one place, up (-1) or down (1). */
  protected move(index: number, by: -1 | 1): void {
    this.drop(index, index + by);
  }

  protected drop(from: number, to: number): void {
    this.field()().value.update(items => {
      const moved = [...items];
      moveItemInArray(moved, from, to);
      return moved;
    });
  }

  /** While an item is dragged, the app's gestures wait (`DragStateService`). */
  protected setDragging(dragging: boolean): void {
    this.dragging = dragging;
    this.drag.isDragging.set(dragging);
  }
}
