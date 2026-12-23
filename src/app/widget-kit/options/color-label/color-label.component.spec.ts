import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { ColorLabelComponent } from './color-label.component';

describe('ColorLabelComponent', () => {
  let fixture: ComponentFixture<ColorLabelComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [ColorLabelComponent] }).compileComponents();
    fixture = TestBed.createComponent(ColorLabelComponent);
  });

  it('shows the theme colour label with a swatch painted from the theme variable', () => {
    fixture.componentRef.setInput('value', 'blue');
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent?.trim()).toBe('Blue');
    expect((el.querySelector('.swatch') as HTMLElement).style.background).toContain('var(--kip-blue-color)');
  });
});
