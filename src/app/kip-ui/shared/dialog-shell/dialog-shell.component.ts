import { NgComponentOutlet } from '@angular/common';
import { Component, computed, inject, Injector, type Signal, type StaticProvider, type Type, viewChild } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatDividerModule } from '@angular/material/divider';
import { MatIconModule } from '@angular/material/icon';

/** What a dialog shows in KIP's dialog shell: a title, and a component for its body with that component's inputs. */
export interface DialogShellData {
  title: string;
  /** An image before the title, such as the icon of an AIS target. */
  iconHref?: string;
  /** The component of the body. */
  content: Type<unknown>;
  /** The inputs of the body's component, by name. */
  inputs?: Record<string, unknown>;
  /** What the body's component injects, for what it needs as soon as it is created. */
  providers?: StaticProvider[];
  /** The label of the main action, such as Save: the shell then shows Cancel and this action. The body is a `DialogShellContent`. */
  action?: string;
}

/** A body with a main action: the shell's action button calls `submit()`. */
export interface DialogShellContent {
  submit(): void;
  /** While false, the action button is disabled. */
  readonly canSubmit?: Signal<boolean>;
}

/**
 * KIP's dialog shell: a header with the title and a close button, a body that scrolls under it, and, when the dialog
 * has a main action, Cancel and that action at the bottom. The body is a component given by the caller, with its inputs.
 * The close button and Cancel close the dialog with `false`.
 *
 * @example
 * dialog.open(DialogShellComponent, { data: { title: 'Target', content: DialogAisTargetComponent, inputs: { track } } });
 */
@Component({
  selector: 'dialog-shell',
  imports: [MatButtonModule, MatDialogModule, MatDividerModule, MatIconModule, NgComponentOutlet],
  templateUrl: './dialog-shell.component.html',
  styleUrl: './dialog-shell.component.scss'
})
export class DialogShellComponent {
  protected readonly data = inject<DialogShellData>(MAT_DIALOG_DATA);
  protected readonly injector = this.data.providers ? Injector.create({ providers: this.data.providers, parent: inject(Injector) }) : undefined;
  private readonly outlet = viewChild(NgComponentOutlet);
  private readonly content = computed(() => this.outlet()?.componentInstance as DialogShellContent | undefined);
  protected readonly canSubmit = computed(() => this.content()?.canSubmit?.() ?? true);

  protected submit(): void {
    this.content()?.submit();
  }
}
