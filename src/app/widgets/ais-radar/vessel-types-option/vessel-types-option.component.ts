import { Component, input } from '@angular/core';
import type { FieldTree } from '@angular/forms/signals';
import { MatCheckbox } from '@angular/material/checkbox';
import type { OwnControl } from '../../../core/widget/widget-options';
import { VESSEL_ICON_KEYS, vesselTypeLabel } from '../ais-icon-registry';

/** The types of vessels that the radar hides, in the options of the widget. */
@Component({
  selector: 'vessel-types-option',
  templateUrl: './vessel-types-option.component.html',
  styleUrl: './vessel-types-option.component.scss',
  imports: [MatCheckbox]
})
export class VesselTypesOptionComponent {
  public readonly field = input.required<FieldTree<string[]>>();

  protected readonly types = VESSEL_ICON_KEYS
    .filter(key => key !== 'vessel/self' && key !== 'vessel/unknown' && key !== 'vessel/spare')
    .map(key => ({ key, label: vesselTypeLabel(key) }));

  protected toggle(key: string, on: boolean): void {
    this.field()().value.update(keys => on ? [...keys, key] : keys.filter(item => item !== key));
  }
}

export const VESSEL_TYPES: OwnControl = { control: VesselTypesOptionComponent };
