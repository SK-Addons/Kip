import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { ErrorLabelComponent } from './error-label.component';

describe('ErrorLabelComponent', () => {
  let fixture: ComponentFixture<ErrorLabelComponent>;
  const el = (): HTMLElement => fixture.nativeElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [ErrorLabelComponent] }).compileComponents();
    fixture = TestBed.createComponent(ErrorLabelComponent);
    fixture.componentRef.setInput('label', 'Data');
  });

  it('shows the label alone without an error', () => {
    fixture.detectChanges();

    expect(el().textContent?.trim()).toBe('Data');
    expect(el().classList.contains('invalid')).toBe(false);
  });

  it('shows an error icon and says so to a screen reader with an error', () => {
    fixture.componentRef.setInput('invalid', true);
    fixture.detectChanges();

    expect(el().classList.contains('invalid')).toBe(true);
    expect(el().querySelector('mat-icon')?.textContent).toBe('error');
    expect(el().querySelector('.cdk-visually-hidden')?.textContent).toBe('(has errors)');
  });
});
