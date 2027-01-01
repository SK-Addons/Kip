import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { NO_READING } from '../../../../widget-kit/runtime/widget-reading';
import { ZonedValueComponent } from './zoned-value.component';

describe('ZonedValueComponent', () => {
  it('writes -- for a value that its unit gives no number for, such as the consumption of a stopped boat', () => {
    const fixture = TestBed.createComponent(ZonedValueComponent);
    fixture.componentRef.setInput('reading', { ...NO_READING, unit: 'L/nm' });
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('.value')?.textContent).toBe('--L/nm');
  });
});
