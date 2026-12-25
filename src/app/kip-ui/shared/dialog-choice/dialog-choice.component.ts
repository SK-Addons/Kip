import { Component, inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogTitle } from '@angular/material/dialog';
import { MatButton } from '@angular/material/button';

/** A question with one or two answers, each of which leads somewhere usable: no close button, no Escape. */
export interface IDialogChoiceData {
  title: string;
  /** Paragraphs of the question. */
  message: string[];
  /** The recommended answer (filled button); the dialog closes with true. */
  primaryLabel: string;
  /** The other answer (text button); the dialog closes with false. Without it, only the primary answer. */
  secondaryLabel?: string;
  /**
   * A confirmation of a loss: the primary answer is a text button too, after the secondary one, which has the focus.
   * Needs `secondaryLabel`.
   */
  textPrimary?: boolean;
}

/**
 * Asks a question with two answers. Opened with `DialogService.openChoiceDialog`.
 */
@Component({
  selector: 'dialog-choice',
  templateUrl: './dialog-choice.component.html',
  styleUrl: './dialog-choice.component.scss',
  imports: [MatButton, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogTitle]
})
export class DialogChoiceComponent {
  protected readonly data = inject<IDialogChoiceData>(MAT_DIALOG_DATA);
}
