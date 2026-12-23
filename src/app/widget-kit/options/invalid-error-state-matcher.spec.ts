import { describe, expect, it } from 'vitest';
import { FormControl, Validators } from '@angular/forms';
import { InvalidErrorStateMatcher } from './invalid-error-state-matcher';

describe('InvalidErrorStateMatcher', () => {
  const matcher = new InvalidErrorStateMatcher();

  it('shows an error at once, before the field is touched', () => {
    const control = new FormControl('', Validators.required);

    expect(control.touched).toBe(false);
    expect(matcher.isErrorState(control)).toBe(true);
  });

  it('shows none for a valid or a disabled field', () => {
    expect(matcher.isErrorState(new FormControl('x', Validators.required))).toBe(false);
    expect(matcher.isErrorState(new FormControl({ value: '', disabled: true }, Validators.required))).toBe(false);
  });
});
