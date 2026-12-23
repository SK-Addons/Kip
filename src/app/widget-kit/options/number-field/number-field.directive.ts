import { Directive, ElementRef, inject } from '@angular/core';
import { type ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';

/**
 * Makes a number input of a signal form give a number, or null while its text is not one. Unlike `[formField]` alone, it
 * never rewrites what the user is typing ("000" on the way from 1000 to 2000), and an unfinished number ("-") is an
 * empty field for the form's rules, which have a message for it.
 *
 * @example <input matInput type="number" kipNumberField [formField]="field()" />
 */
@Directive({
  selector: 'input[kipNumberField]',
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: NumberFieldDirective, multi: true }],
  host: { '(input)': 'changed(parse())', '(blur)': 'touched()' }
})
export class NumberFieldDirective implements ControlValueAccessor {
  private readonly input = inject<ElementRef<HTMLInputElement>>(ElementRef).nativeElement;
  protected changed: (value: number | null) => void = () => undefined;
  protected touched: () => void = () => undefined;

  /** @param value The form's value; a config saved by an earlier version can hold it as text. */
  public writeValue(value: number | string | null | undefined): void {
    const next = value === null || value === undefined || value === '' ? null : Number(value);
    if (next !== this.parse()) this.input.value = next === null ? '' : String(next);
  }

  public registerOnChange(changed: (value: number | null) => void): void {
    this.changed = changed;
  }

  public registerOnTouched(touched: () => void): void {
    this.touched = touched;
  }

  public setDisabledState(disabled: boolean): void {
    this.input.disabled = disabled;
  }

  protected parse(): number | null {
    return this.input.value === '' ? null : Number(this.input.value);
  }
}
