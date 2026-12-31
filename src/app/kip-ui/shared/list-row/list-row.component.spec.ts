import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { ListRowComponent } from './list-row.component';

@Component({
  imports: [ListRowComponent],
  template: `<button list-row icon="dashboard" [detail]="detail()" [selected]="selected()" [disabled]="disabled()" (click)="clicked()">Cruise</button>`
})
class TestPageComponent {
  readonly detail = signal<string | undefined>(undefined);
  readonly selected = signal(false);
  readonly disabled = signal(false);
  readonly clicked = vi.fn();
}

describe('ListRowComponent', () => {
  const render = () => {
    const fixture = TestBed.createComponent(TestPageComponent);
    fixture.detectChanges();
    const row = (fixture.nativeElement as HTMLElement).querySelector('button')!;
    return { fixture, page: fixture.componentInstance, row, text: (part: string) => row.querySelector(part)?.textContent };
  };

  it('shows its icon, its name and the mark of its actions, and a detail only when it has one', () => {
    const { fixture, page, text } = render();
    expect([text('.icon'), text('.name'), text('.end'), text('.detail')]).toEqual(['dashboard', 'Cruise', 'more_vert', undefined]);

    page.detail.set('Default template');
    fixture.detectChanges();
    expect(text('.detail')).toBe('Default template');
  });

  it('says to screen readers that it is the current one of its list', () => {
    const { fixture, page, row } = render();
    expect(row.hasAttribute('aria-current')).toBe(false);

    page.selected.set(true);
    fixture.detectChanges();
    expect(row.getAttribute('aria-current')).toBe('true');
  });

  it('is a plain button: it sends no form, and does nothing while disabled', () => {
    const { fixture, page, row } = render();
    expect(row.type).toBe('button');
    row.click();
    expect(page.clicked).toHaveBeenCalledOnce();

    page.disabled.set(true);
    fixture.detectChanges();
    row.click();
    expect(page.clicked).toHaveBeenCalledOnce();
  });
});
