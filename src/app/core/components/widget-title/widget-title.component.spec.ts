import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { WidgetTitleComponent } from './widget-title.component';

describe('WidgetTitleComponent', () => {
  let fixture: ComponentFixture<WidgetTitleComponent>;
  let host: HTMLElement;

  beforeEach(() => {
    fixture = TestBed.createComponent(WidgetTitleComponent);
    fixture.componentRef.setInput('text', 'Speed Over Ground');
    fixture.detectChanges();
    host = fixture.nativeElement;
  });

  it('shows the text', () => {
    expect(host.textContent?.trim()).toBe('Speed Over Ground');
  });

  it('has the dim shade of the colour, or the full colour', () => {
    fixture.componentRef.setInput('color', 'blue');
    fixture.detectChanges();
    expect(host.style.color).toBe('var(--kip-blue-dim-color)');

    fixture.componentRef.setInput('dim', false);
    fixture.detectChanges();
    expect(host.style.color).toBe('var(--kip-blue-color)');
  });

  it.each([undefined, 'no-such-color'])('has the contrast colour when the colour is %s', color => {
    fixture.componentRef.setInput('color', color);
    fixture.detectChanges();

    expect(host.style.color).toBe('var(--kip-contrast-dim-color)');
  });
});
