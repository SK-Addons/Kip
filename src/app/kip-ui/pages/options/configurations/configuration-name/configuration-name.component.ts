import { Component, computed, inject, input, OnInit } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormControl, FormGroup, ReactiveFormsModule, ValidationErrors } from '@angular/forms';
import { ErrorStateMatcher } from '@angular/material/core';
import { MatDialogRef } from '@angular/material/dialog';
import { MatError, MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatOption, MatSelect, MatSelectTrigger } from '@angular/material/select';
import { map, startWith } from 'rxjs';
import { nameProblem } from '../../../../../core/config/config-rules';
import type { DialogShellContent } from '../../../../shared/dialog-shell/dialog-shell.component';

/** A choice of what a new profile or template starts from (CF-B3). */
export interface IConfigurationSourceChoice {
  /** `empty`, `demo`, or a template's id. */
  value: string;
  label: string;
  /** Trailing text, such as Default. */
  hint?: string;
}

/** What the dialog gives back: the name, and what to start from when it was asked. */
export interface IConfigurationNameResult {
  name: string;
  source: string;
}

/** A name in use is told at once; a missing one once the field was left, or on sending (CF-S2). */
class NameErrorMatcher implements ErrorStateMatcher {
  public isErrorState(control: AbstractControl | null): boolean {
    return !!control && control.invalid && (control.hasError('taken') || control.touched);
  }
}

/**
 * The body of the dialogs that name a profile or a template (CF-B3, CF-B2 Rename, CF-S2): the name, and for New what it
 * starts from. Enter in the name sends; the action is greyed while the name cannot be given.
 */
@Component({
  selector: 'configuration-name',
  templateUrl: './configuration-name.component.html',
  styleUrl: './configuration-name.component.scss',
  imports: [ReactiveFormsModule, MatFormField, MatLabel, MatInput, MatError, MatHint, MatSelect, MatSelectTrigger, MatOption]
})
export class ConfigurationNameComponent implements DialogShellContent, OnInit {
  private readonly dialogRef = inject(MatDialogRef);

  /** The name to start with. */
  public readonly name = input('');
  /** The names of the list, without the one renamed. */
  public readonly taken = input<readonly string[]>([]);
  /** What a new one may start from; none for Rename. */
  public readonly sources = input<readonly IConfigurationSourceChoice[] | null>(null);
  /** A line under the name, such as what happens once it is made. */
  public readonly hint = input('');

  protected readonly matcher = new NameErrorMatcher();
  protected readonly form = new FormGroup({
    name: new FormControl('', { nonNullable: true, validators: [control => this.problem(control)] }),
    source: new FormControl('empty', { nonNullable: true })
  });
  private readonly valid = toSignal(this.form.statusChanges.pipe(startWith(this.form.status), map(status => status === 'VALID')), { initialValue: false });
  public readonly canSubmit = computed(() => this.valid());
  private readonly source = toSignal(this.form.controls.source.valueChanges.pipe(startWith(this.form.controls.source.value)), { initialValue: 'empty' });
  /** The choice as the field shows it: without its trailing text. */
  protected readonly sourceLabel = computed(() => this.sources()?.find(({ value }) => value === this.source())?.label ?? '');

  public ngOnInit(): void {
    this.form.controls.name.setValue(this.name());
  }

  public submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { name, source } = this.form.getRawValue();
    this.dialogRef.close({ name: name.trim(), source } satisfies IConfigurationNameResult);
  }

  /** A name of spaces only is no name (CF-S2). */
  private problem(control: AbstractControl<string>): ValidationErrors | null {
    const problem = nameProblem(control.value ?? '', this.taken());
    return problem ? { [problem]: true } : null;
  }
}
