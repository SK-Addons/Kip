import { Component, computed, inject, input, OnInit } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormControl, FormGroup, ReactiveFormsModule, ValidationErrors } from '@angular/forms';
import { MatDialogRef } from '@angular/material/dialog';
import { MatError, MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { SettingsWarningComponent } from '../../../../shared/settings-warning/settings-warning.component';
import { MatInput } from '@angular/material/input';
import { startWith } from 'rxjs';
import type { TUploadChoice } from '../../../../../core/config/config-collection';
import { nameProblem, sameName } from '../../../../../core/config/config-rules';
import type { DialogShellContent } from '../../../../shared/dialog-shell/dialog-shell.component';

/** What the Upload dialog gives back: the name, and what to do with the one of that name. */
export interface IConfigurationUploadResult {
  name: string;
  choice?: TUploadChoice;
}

/**
 * The body of Upload (CF-B5, CF-A4): the file, what it is, a name filled in from the file, and when the name is in
 * use, Replace or Keep both. Also the body of Can't use this file, with only the file and why (`refused`).
 */
@Component({
  selector: 'configuration-upload',
  templateUrl: './configuration-upload.component.html',
  styleUrl: './configuration-upload.component.scss',
  imports: [ReactiveFormsModule, MatFormField, MatLabel, MatInput, MatError, MatHint, MatIcon, SettingsWarningComponent]
})
export class ConfigurationUploadComponent implements DialogShellContent, OnInit {
  private readonly dialogRef = inject(MatDialogRef);

  /** The file's name. */
  public readonly file = input('');
  /** What the file is, under its name; none for a file KIP cannot use. */
  public readonly kind = input('');
  /** Why KIP cannot use the file: the dialog then only tells it. */
  public readonly refused = input('');
  /** The file is from an earlier KIP: it is updated (CF-U2). */
  public readonly older = input(false);
  /** The name filled in. */
  public readonly name = input('');
  /** The names of the list. */
  public readonly taken = input<readonly string[]>([]);
  /** "profile" or "template". */
  public readonly noun = input('profile');
  /** The name of the one open now, or being edited: replacing it shows its new dashboards. */
  public readonly shown = input<string | null>(null);
  /** A line under the name. */
  public readonly hint = input('');

  protected readonly nameControl = new FormControl('', { nonNullable: true, validators: [control => this.problem(control)] });
  /** Its form: Enter in the name sends, as Upload does. */
  protected readonly form = new FormGroup({ name: this.nameControl });
  private readonly typed = toSignal(this.nameControl.valueChanges.pipe(startWith(this.nameControl.value)), { initialValue: '' });
  /** The one of the same name, when there is one. */
  protected readonly clash = computed(() => {
    const name = this.typed().trim();
    return name ? this.taken().find(other => sameName(other, name)) ?? null : null;
  });
  protected readonly clashText = computed(() => {
    const clash = this.clash();
    if (!clash) return '';
    const shown = this.shown() !== null && sameName(this.shown()!, clash) ? (this.noun() === 'template' ? ' It is the one being edited.' : ' It is the one open now.') : '';
    return `A ${this.noun()} named “${clash}” already exists.${shown}`;
  });
  /** What to know before uploading: why KIP cannot use the file, the name in use, or an earlier KIP's file. */
  protected readonly notice = computed(() =>
    this.refused() || this.clashText() || (this.older() ? 'This configuration is from an earlier version of KIP. It will be updated.' : ''));
  public readonly canSubmit = computed(() => !!this.refused() || nameProblem(this.typed(), []) === null);
  public readonly actionLabel = computed(() => this.refused() ? 'OK' : this.clash() ? 'Keep both' : 'Upload');
  public readonly alternativeLabel = computed(() => !this.refused() && this.clash() ? 'Replace' : null);

  public ngOnInit(): void {
    this.nameControl.setValue(this.name());
  }

  public submit(): void {
    if (this.refused()) {
      this.dialogRef.close(false);
      return;
    }
    if (this.nameControl.invalid) {
      this.nameControl.markAsTouched();
      return;
    }
    this.dialogRef.close({ name: this.nameControl.value.trim(), ...(this.clash() && { choice: 'keep-both' }) } satisfies IConfigurationUploadResult);
  }

  public alternative(): void {
    if (this.clash()) this.dialogRef.close({ name: this.nameControl.value.trim(), choice: 'replace' } satisfies IConfigurationUploadResult);
  }

  private problem(control: AbstractControl<string>): ValidationErrors | null {
    return nameProblem(control.value ?? '', []) === 'required' ? { required: true } : null;
  }
}
