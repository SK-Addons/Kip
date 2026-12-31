import { Component } from '@angular/core';
import { InteractivityChecker } from '@angular/cdk/a11y';
import { TestBed } from '@angular/core/testing';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { MatDialog } from '@angular/material/dialog';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InputInUseService } from '../input/input-in-use.service';
import { provideOverlayDefaults } from './overlay-defaults';

@Component({ template: '<button id="close">Close</button><input id="name" cdkFocusInitial>' })
class TestDialogComponent {}

@Component({ template: '<button id="copy">Copy</button><button id="delete">Delete</button>' })
class TestSheetComponent {}

describe('provideOverlayDefaults', () => {
  const input = { isTouch: () => false, isKeyboard: () => false };
  const use = (what: 'touch' | 'mouse' | 'keyboard') => {
    input.isTouch = () => what === 'touch';
    input.isKeyboard = () => what === 'keyboard';
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [
      provideOverlayDefaults(),
      { provide: InputInUseService, useValue: input },
      // jsdom has no layout: every control would be hidden.
      { provide: InteractivityChecker, useValue: { isFocusable: () => true, isTabbable: (control: HTMLElement) => control.tabIndex >= 0 } }
    ] });
  });
  afterEach(() => {
    TestBed.inject(MatDialog).closeAll();
    TestBed.inject(MatBottomSheet).dismiss();
  });

  it.each([['keyboard', 'name'], ['mouse', 'name'], ['touch', null]] as const)('opens a dialog on its main field, but on itself after a touch (%s)', async (what, id) => {
    use(what);
    TestBed.inject(MatDialog).open(TestDialogComponent);
    TestBed.tick();
    await vi.waitFor(() => {
      TestBed.tick();
      if (id) expect(document.activeElement?.id).toBe(id);
      else expect(document.activeElement?.localName).toBe('mat-dialog-container');
    });
  });

  it.each([['keyboard', 'button'], ['mouse', 'mat-bottom-sheet-container'], ['touch', 'mat-bottom-sheet-container']] as const)('opens a bottom sheet on its first action with the keyboard only (%s)', async (what, name) => {
    use(what);
    TestBed.inject(MatBottomSheet).open(TestSheetComponent);
    await vi.waitFor(() => {
      TestBed.tick();
      expect(document.activeElement?.localName).toBe(name);
    });
  });

  it('closes a bottom sheet with Escape', async () => {
    use('keyboard');
    const dismissed = vi.fn();
    TestBed.inject(MatBottomSheet).open(TestSheetComponent).afterDismissed().subscribe(dismissed);
    TestBed.tick();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true } as KeyboardEventInit));
    await vi.waitFor(() => expect(dismissed).toHaveBeenCalled());
  });
});
