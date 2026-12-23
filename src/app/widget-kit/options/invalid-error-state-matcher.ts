import { AbstractControl } from '@angular/forms';
import type { Field } from '@angular/forms/signals';
import { ErrorStateMatcher } from '@angular/material/core';

/**
 * Shows a field's error as soon as its value is invalid, not only once the user has touched it (Material's
 * default). The widget options open on a saved configuration: an error there must show at once, with its tab
 * and its group, so the user sees what keeps the options from being saved.
 *
 * @example
 * providers: [{ provide: ErrorStateMatcher, useClass: InvalidErrorStateMatcher }]
 */
export class InvalidErrorStateMatcher implements ErrorStateMatcher {
  /**
   * @param control The field's control.
   * @returns True while the control is invalid (a disabled control is never invalid).
   */
  isErrorState(control: AbstractControl | null): boolean {
    return !!control?.invalid;
  }

  /** The same for a field of a signal form. */
  isSignalErrorState(field: Field<unknown> | null): boolean {
    return !!field?.().invalid();
  }
}
