import { Component, input } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { InteractivityChecker } from '@angular/cdk/a11y';
import { BreakpointObserver } from '@angular/cdk/layout';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { BehaviorSubject, map } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InputInUseService } from '../../../core/input/input-in-use.service';
import { DialogShellComponent, type DialogShellContent, type DialogShellData } from './dialog-shell.component';

@Component({ selector: 'test-body', template: '<p class="body-text">{{ text() }}</p>' })
class TestBodyComponent {
  public readonly text = input('');
}

@Component({ selector: 'test-form', template: '' })
class TestFormComponent implements DialogShellContent {
  public readonly submit = vi.fn();
}

@Component({ selector: 'test-fields', template: '<button disabled>No</button><button id="first">First</button><input id="field">' })
class TestFieldsComponent {}

@Component({ selector: 'test-search', template: '<button>First</button><input id="search" cdkFocusInitial>' })
class TestSearchComponent {}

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

  describe('focus', () => {
    let container: HTMLElement;
    const openIn = (data: DialogShellData, touch = false) => {
      // jsdom has no layout: every control would be hidden.
      TestBed.overrideProvider(InteractivityChecker, { useValue: { isFocusable: (control: HTMLButtonElement) => !control.disabled, isTabbable: (control: HTMLElement) => control.tabIndex >= 0 } });
      TestBed.overrideProvider(InputInUseService, { useValue: { isTouch: () => touch } });
      const element = open(data);
      container = document.createElement('mat-dialog-container');
      container.tabIndex = -1;
      container.append(element);
      document.body.append(container);
      TestBed.tick();
      return element;
    };
    const marked = () => Array.from(container.querySelectorAll('[cdkFocusInitial]')).map(control => control.id);
    const next = (content: DialogShellData['content']) => {
      fixture.componentInstance.show({ title: 'Next', content });
      fixture.detectChanges();
      TestBed.tick();
    };
    afterEach(() => container.remove());

    it('starts in the body: what it marks, else its first control that works', () => {
      openIn({ title: 'List', content: TestSearchComponent });
      expect(marked()).toEqual(['search']);
      next(TestFieldsComponent);
      expect(marked()).toEqual(['first']);
    });

    it('starts on the main action of a question', () => {
      const element = openIn({ title: 'Delete?', content: TestFormComponent, action: 'Delete', focusAction: true });
      expect(element.querySelector('[cdkFocusInitial]')).toBe(button(element, 'Delete'));
    });

    it('goes to the next step with it, and to its search on the way back', () => {
      openIn({ title: 'List', content: TestSearchComponent });
      next(TestFieldsComponent);
      expect(document.activeElement?.id).toBe('first');
      next(TestSearchComponent);
      expect(document.activeElement?.id).toBe('search');
    });

    it('stays on the dialog, not on a field, after a touch', () => {
      openIn({ title: 'List', content: TestFieldsComponent }, true);
      next(TestSearchComponent);
      expect(document.activeElement).toBe(container);
    });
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
