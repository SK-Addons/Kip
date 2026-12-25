import { NgComponentOutlet } from '@angular/common';
import { Component, inject, type Type } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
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
}

/**
 * KIP's dialog shell: a header with the title and a close button, and a body that scrolls under it. The body is a
 * component given by the caller, with its inputs. The close button closes the dialog with `false`.
 *
 * @example
 * dialog.open(DialogShellComponent, { data: { title: 'Target', content: DialogAisTargetComponent, inputs: { track } } });
 */
@Component({
  selector: 'dialog-shell',
  imports: [MatButtonModule, MatDialogModule, MatIconModule, NgComponentOutlet],
  templateUrl: './dialog-shell.component.html',
  styleUrl: './dialog-shell.component.scss'
})
export class DialogShellComponent {
  protected readonly data = inject<DialogShellData>(MAT_DIALOG_DATA);
}
