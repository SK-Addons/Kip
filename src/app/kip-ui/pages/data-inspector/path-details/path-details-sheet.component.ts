import { Component, Signal, inject } from '@angular/core';
import { MAT_BOTTOM_SHEET_DATA } from '@angular/material/bottom-sheet';
import type { IConversionPathList } from '../../../../core/data/units.service';
import type { InspectorPath } from '../data-inspector.model';
import { PathDetailsComponent } from './path-details.component';

/** What the Data Inspector gives its bottom sheet: live signals, so the details follow the data. */
export interface PathDetailsSheetData {
  entry: Signal<InspectorPath | null>;
  unit: Signal<string | null>;
  conversions: Signal<IConversionPathList | null>;
  setUnit: (unit: string) => void;
  close: () => void;
}

/** The path details in a bottom sheet, on a phone. */
@Component({
  selector: 'path-details-sheet',
  templateUrl: './path-details-sheet.component.html',
  styleUrl: './path-details-sheet.component.scss',
  imports: [PathDetailsComponent]
})
export class PathDetailsSheetComponent {
  protected readonly data = inject<PathDetailsSheetData>(MAT_BOTTOM_SHEET_DATA);
}
