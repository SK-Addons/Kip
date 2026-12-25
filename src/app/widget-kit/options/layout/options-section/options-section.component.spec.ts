import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { OptionsSectionComponent } from './options-section.component';

describe('OptionsSectionComponent', () => {
  let fixture: ComponentFixture<OptionsSectionComponent>;
  const el = (): HTMLElement => fixture.nativeElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [OptionsSectionComponent] }).compileComponents();
    fixture = TestBed.createComponent(OptionsSectionComponent);
    fixture.componentRef.setInput('label', 'Background Graph');
  });

  it('shows its title, without an error', () => {
    fixture.detectChanges();

    expect(el().querySelector('h3')?.textContent?.trim()).toBe('Background Graph');
    expect(el().classList.contains('invalid')).toBe(false);
    expect(el().querySelector('mat-icon')).toBeNull();
  });

  it('shows an error icon and says so to a screen reader when an option inside has an error', () => {
    fixture.componentRef.setInput('invalid', true);
    fixture.detectChanges();

    expect(el().classList.contains('invalid')).toBe(true);
    expect(el().querySelector('mat-icon')?.textContent).toBe('error');
    expect(el().querySelector('h3')?.textContent).toContain('(has errors)');
  });
});
