import { Component, input } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BreakpointObserver } from '@angular/cdk/layout';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { BehaviorSubject, map } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DialogShellComponent, type DialogShellContent, type DialogShellData } from './dialog-shell.component';

@Component({ selector: 'test-body', template: '<p class="body-text">{{ text() }}</p>' })
class TestBodyComponent {
  public readonly text = input('');
}

@Component({ selector: 'test-form', template: '' })
class TestFormComponent implements DialogShellContent {
  public readonly submit = vi.fn();
}

describe('DialogShellComponent', () => {
  let fixture: ComponentFixture<DialogShellComponent>;
  const close = vi.fn();

  const phone = new BehaviorSubject(false);
  const open = (data: DialogShellData): HTMLElement => {
    close.mockReset();
    TestBed.configureTestingModule({
      imports: [DialogShellComponent],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: { close } },
        { provide: BreakpointObserver, useValue: { observe: () => phone.pipe(map(matches => ({ matches, breakpoints: {} }))) } }
      ]
    });
    fixture = TestBed.createComponent(DialogShellComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  it('puts the subject before the title and a middle dot, apart, so only the subject is cut', () => {
    const element = open({ title: 'Options', subject: 'Depth', content: TestBodyComponent });

    expect(element.querySelector('h2 .subject')?.textContent).toBe('Depth');
    expect(element.querySelector('h2 .title-text')?.textContent).toBe('Options');
    expect(element.querySelector('h2')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Depth · Options');
  });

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

  const bodyOf = () => fixture.debugElement.query(node => node.componentInstance instanceof TestFormComponent).componentInstance as TestFormComponent;
  const button = (element: HTMLElement, text: string) =>
    [...element.querySelectorAll<HTMLButtonElement>('mat-dialog-actions button')].find(candidate => candidate.textContent?.includes(text))!;

  it('gives its main action to the body, always enabled', () => {
    const element = open({ title: 'Widget Options', content: TestFormComponent, action: 'Save' });

    button(element, 'Save').click();

    expect(button(element, 'Save').disabled).toBe(false);
    expect(bodyOf().submit).toHaveBeenCalledTimes(1);
  });

  it('shows the next step in the same dialog, with the way back', () => {
    const element = open({ title: 'Add Widget', content: TestBodyComponent, inputs: { text: 'List' } });
    const back = vi.fn();
    expect(element.querySelector('button[aria-label="Back"]')).toBeNull();

    fixture.componentInstance.show({ title: 'New Numeric', content: TestBodyComponent, inputs: { text: 'Options' }, back });
    fixture.detectChanges();
    element.querySelector<HTMLButtonElement>('button[aria-label="Back"]')!.click();

    expect(element.querySelector('h2')?.textContent).toContain('New Numeric');
    expect(element.querySelector('.body-text')?.textContent).toBe('Options');
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('shows a progress bar while some work runs', async () => {
    const element = open({ title: 'Add Widget', content: TestBodyComponent });
    let done!: () => void;

    const loading = fixture.componentInstance.whileLoading(new Promise<void>(resolve => { done = resolve; }));
    fixture.detectChanges();
    expect(element.querySelector('mat-progress-bar')).not.toBeNull();

    done();
    await loading;
    fixture.detectChanges();
    expect(element.querySelector('mat-progress-bar')).toBeNull();
  });

  describe('on a phone, full screen', () => {
    beforeEach(() => phone.next(true));
    afterEach(() => phone.next(false));
    const buttons = (element: HTMLElement) => [...element.querySelectorAll('.top-bar button')].map(button => button.textContent?.trim());

    it('shows a top bar with ✕ at the left, the title and the main action, and no bottom row', () => {
      const element = open({ title: 'Widget Options', content: TestFormComponent, action: 'Save', fullScreenOnPhone: true });

      expect(buttons(element)).toEqual(['close', 'Save']);
      expect(element.querySelector('.top-bar h2')?.textContent).toContain('Widget Options');
      expect(element.querySelector('mat-dialog-actions')).toBeNull();
      element.querySelector<HTMLButtonElement>('.top-bar .lead')!.click();
      expect(close).toHaveBeenLastCalledWith(false);
    });

    it('puts ← in place of ✕ in a step with the way back', () => {
      const back = vi.fn();
      const element = open({ title: 'New Numeric', content: TestFormComponent, action: 'Add', back, fullScreenOnPhone: true });

      element.querySelector<HTMLButtonElement>('.top-bar .lead')!.click();

      expect(buttons(element)).toEqual(['arrow_back', 'Add']);
      expect(back).toHaveBeenCalledTimes(1);
    });

    it('keeps the header of a dialog that is not full screen', () => {
      const element = open({ title: 'Target', content: TestBodyComponent });

      expect(element.querySelector('.top-bar')).toBeNull();
      expect(element.querySelector('.header button[aria-label="Close"]')).not.toBeNull();
    });
  });
});
