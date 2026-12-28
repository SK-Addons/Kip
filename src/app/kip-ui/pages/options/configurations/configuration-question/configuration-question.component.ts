import { Component, inject, input } from '@angular/core';
import { MatDialogRef } from '@angular/material/dialog';
import type { DialogShellContent } from '../../../../shared/dialog-shell/dialog-shell.component';

/** The body of a question of the Configurations tab, such as Delete: one line above its actions (CF-S2). */
@Component({
  selector: 'configuration-question',
  templateUrl: './configuration-question.component.html',
  styleUrl: './configuration-question.component.scss'
})
export class ConfigurationQuestionComponent implements DialogShellContent {
  private readonly dialogRef = inject(MatDialogRef);

  public readonly text = input('');

  public submit(): void {
    this.dialogRef.close(true);
  }
}
