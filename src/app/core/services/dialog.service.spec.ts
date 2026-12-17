import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DialogService } from './dialog.service';

describe('DialogService', () => {
  let service: DialogService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(DialogService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it.each([
    [undefined, 'Widget Options'],
    ['Container Options', 'Container Options']
  ])('opens the options of a widget with the title %s', (title, expected) => {
    const titleDialog = signal('Widget Options');
    vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({ componentInstance: { titleDialog } } as unknown as MatDialogRef<unknown>);

    service.openWidgetOptions({ displayName: 'Engines' }, title);

    expect(titleDialog()).toBe(expected);
  });
});
