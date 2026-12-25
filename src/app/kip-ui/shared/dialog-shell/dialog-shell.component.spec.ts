import { Component, input, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BreakpointObserver } from '@angular/cdk/layout';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { BehaviorSubject, map, Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DialogShellComponent, type DialogShellContent, type DialogShellData } from './dialog-shell.component';

@Component({ selector: 'test-body', template: '<p class="body-text">{{ text() }}</p>' })
class TestBodyComponent {
  public readonly text = input('');
}

@Component({ selector: 'test-form', template: '' })
class TestFormComponent implements DialogShellContent {
  public readonly dirty = signal(false);
  public readonly submit = vi.fn();
}

describe('DialogShellComponent', () => {
  let fixture: ComponentFixture<DialogShellComponent>;
  const close = vi.fn();
  const backdrop = new Subject<MouseEvent>();
  const keys = new Subject<KeyboardEvent>();

  const phone = new BehaviorSubject(false);
  const open = (data: DialogShellData): HTMLElement => {
    close.mockReset();
    TestBed.configureTestingModule({
      imports: [DialogShellComponent],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: { close, disableClose: false, backdropClick: () => backdrop, keydownEvents: () => keys } },
        { provide: BreakpointObserver, useValue: { observe: () => phone.pipe(map(matches => ({ matches, breakpoints: {} }))) } }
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

  const bodyOf = () => fixture.debugElement.query(node => node.componentInstance instanceof TestFormComponent).componentInstance as TestFormComponent;
  const button = (element: HTMLElement, text: string) =>
    [...element.querySelectorAll<HTMLButtonElement>('mat-dialog-actions button')].find(candidate => candidate.textContent?.includes(text))!;

  it('gives its main action to the body, always enabled', () => {
    const element = open({ title: 'Widget Options', content: TestFormComponent, action: 'Save' });

    button(element, 'Save').click();

    expect(button(element, 'Save').disabled).toBe(false);
    expect(bodyOf().submit).toHaveBeenCalledTimes(1);
  });

  describe('closing a body with changes', () => {
    const confirmDiscard = vi.fn<() => Promise<boolean>>();
    const changed = () => {
      const element = open({ title: 'Widget Options', content: TestFormComponent, action: 'Save', confirmDiscard });
      bodyOf().dirty.set(true);
      return element;
    };

    beforeEach(() => confirmDiscard.mockReset());

    it('asks first, from Cancel, and keeps editing when the user says so', async () => {
      confirmDiscard.mockResolvedValue(false);
      const element = changed();

      button(element, 'Cancel').click();
      await fixture.whenStable();

      expect(confirmDiscard).toHaveBeenCalledTimes(1);
      expect(close).not.toHaveBeenCalled();
    });

    it('closes once the user discards, from Escape or the backdrop as from ✕', async () => {
      confirmDiscard.mockResolvedValue(true);
      changed();

      keys.next(new KeyboardEvent('keydown', { key: 'Escape' }));
      await vi.waitFor(() => expect(close).toHaveBeenCalledTimes(1));
      // Once the first question is over.
      await new Promise(resolve => setTimeout(resolve));
      backdrop.next(new MouseEvent('click'));
      await vi.waitFor(() => expect(close).toHaveBeenCalledTimes(2));

      expect(confirmDiscard).toHaveBeenCalledTimes(2);
      expect(close).toHaveBeenCalledWith(false);
    });

    it('asks before going back, and stays when the user keeps editing', async () => {
      confirmDiscard.mockResolvedValue(false);
      const back = vi.fn();
      const element = open({ title: 'New Numeric', content: TestFormComponent, action: 'Add', back, confirmDiscard });
      bodyOf().dirty.set(true);

      element.querySelector<HTMLButtonElement>('button[aria-label="Back"]')!.click();
      await fixture.whenStable();

      expect(confirmDiscard).toHaveBeenCalledTimes(1);
      expect(back).not.toHaveBeenCalled();
    });

    it('takes Escape and the backdrop from the dialog, to ask first', () => {
      changed();

      expect((TestBed.inject(MatDialogRef) as unknown as { disableClose: boolean }).disableClose).toBe(true);
    });

    it('closes at once without changes', () => {
      const element = open({ title: 'Widget Options', content: TestFormComponent, action: 'Save', confirmDiscard });

      button(element, 'Cancel').click();

      expect(confirmDiscard).not.toHaveBeenCalled();
      expect(close).toHaveBeenCalledWith(false);
    });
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
