import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { ColorOptionComponent } from './color-option.component';

describe('ColorOptionComponent', () => {
  let fixture: ComponentFixture<ColorOptionComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [ColorOptionComponent] }).compileComponents();
    fixture = TestBed.createComponent(ColorOptionComponent);
  });

  it('shows the theme colour label with a swatch painted from the theme variable', () => {
    fixture.componentRef.setInput('value', 'blue');
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent?.trim()).toBe('Blue');
    expect((el.querySelector('.swatch') as HTMLElement).style.background).toContain('var(--kip-blue-color)');
  });
});
