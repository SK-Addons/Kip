import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { SvgBooleanLightComponent } from '../svg-boolean-light/svg-boolean-light.component';
import { SvgBooleanSwitchComponent } from '../svg-boolean-switch/svg-boolean-switch.component';

describe('Switch panel labels', () => {
  for (const component of [SvgBooleanLightComponent, SvgBooleanSwitchComponent]) {
    it(`keeps the ${component.name} label sharp while the indicator changes colour`, () => {
      const fixture = TestBed.createComponent<SvgBooleanLightComponent | SvgBooleanSwitchComponent>(component);
      fixture.componentRef.setInput('dimensions', { width: 300, height: 80 });
      fixture.componentRef.setInput('theme', { green: 'lime', greenDim: 'green', greenDimmer: 'olive' });
      for (const value of [false, true, false]) {
        fixture.componentRef.setInput('controlData', { value, color: 'green', ctrlLabel: 'Cabin' });
        fixture.detectChanges();
        const label = fixture.nativeElement.querySelector('div');
        expect(label.textContent.trim()).toBe('Cabin');
        expect(['', 'none']).toContain(label.style.textShadow);
        const fill = value ? 'lime' : 'olive';
        expect(fixture.nativeElement.querySelector(`circle[fill="${fill}"]`)).toBeTruthy();
      }
    });
  }
});
