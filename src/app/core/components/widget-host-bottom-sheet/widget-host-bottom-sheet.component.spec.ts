import { TestBed } from '@angular/core/testing';
import { MAT_BOTTOM_SHEET_DATA } from '@angular/material/bottom-sheet';
import { describe, expect, it } from 'vitest';
import { WidgetHostBottomSheetComponent, WidgetMenuData } from './widget-host-bottom-sheet.component';
import { ensureTestIconsReady } from '../../../../test-helpers/icon-test-utils';

describe('WidgetHostBottomSheetComponent', () => {
  const widgetActions = ['Duplicate', 'Copy', 'Cut', 'Delete'];

  it.each<[string, WidgetMenuData | null, string[]]>([
    ['a widget', null, widgetActions],
    ['a widget, where a tap outside cannot close the menu', { showCancel: true }, [...widgetActions, 'Close']],
    ['an empty area of a container', { emptyArea: { canPaste: false } }, ['Add Widget', ...widgetActions]],
    ['an empty area of a container, with a copied widget', { emptyArea: { canPaste: true } }, ['Add Widget', 'Paste', ...widgetActions]]
  ])('should offer the actions for %s', (_, data, expected) => {
    TestBed.configureTestingModule({
      imports: [WidgetHostBottomSheetComponent],
      providers: [{ provide: MAT_BOTTOM_SHEET_DATA, useValue: data }]
    });
    ensureTestIconsReady();
    const fixture = TestBed.createComponent(WidgetHostBottomSheetComponent);
    fixture.detectChanges();

    const labels = [...(fixture.nativeElement as HTMLElement).querySelectorAll('button span.mdc-list-item__primary-text')]
      .map(label => label.textContent?.trim());
    expect(labels).toEqual(expected);
  });
});
