import { Component, input, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { describe, expect, it, vi } from 'vitest';
import { DialogShellComponent, type DialogShellContent, type DialogShellData } from './dialog-shell.component';

@Component({ selector: 'test-body', template: '<p class="body-text">{{ text() }}</p>' })
class TestBodyComponent {
  public readonly text = input('');
}

@Component({ selector: 'test-form', template: '' })
class TestFormComponent implements DialogShellContent {
  public readonly canSubmit = signal(false);
  public readonly submit = vi.fn();
}

describe('DialogShellComponent', () => {
  let fixture: ComponentFixture<DialogShellComponent>;
  const close = vi.fn();

  const open = (data: DialogShellData): HTMLElement => {
    TestBed.configureTestingModule({
      imports: [DialogShellComponent],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: { close } }
      ]
    });
    fixture = TestBed.createComponent(DialogShellComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  it('shows the title, and the body component with its inputs', () => {
    const element = open({ title: 'Target', content: TestBodyComponent, inputs: { text: 'MMSI 123' } });

    expect(element.querySelector('h2')?.textContent).toContain('Target');
    expect(element.querySelector('.body .body-text')?.textContent).toBe('MMSI 123');
  });

  it('closes as canceled from its labelled close button', () => {
    const element = open({ title: 'Target', content: TestBodyComponent });
    const button = element.querySelector<HTMLButtonElement>('button[aria-label="Close"]');

    button?.click();

    expect(close).toHaveBeenCalledWith(false);
  });

  it('has no action row without a main action', () => {
    const element = open({ title: 'Target', content: TestBodyComponent });

    expect(element.querySelector('mat-dialog-actions')).toBeNull();
  });

  it('gives its main action to the body, enabled while the body can submit', () => {
    const element = open({ title: 'Widget Options', content: TestFormComponent, action: 'Save' });
    const body = fixture.debugElement.query(node => node.componentInstance instanceof TestFormComponent).componentInstance as TestFormComponent;
    const save = [...element.querySelectorAll<HTMLButtonElement>('mat-dialog-actions button')].find(button => button.textContent?.includes('Save'))!;

    expect(save.disabled).toBe(true);
    body.canSubmit.set(true);
    fixture.detectChanges();
    save.click();

    expect(save.disabled).toBe(false);
    expect(body.submit).toHaveBeenCalledTimes(1);
  });
});
