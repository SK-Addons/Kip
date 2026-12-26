import { Component, input } from '@angular/core';
import type { FieldTree } from '@angular/forms/signals';
import { MatChipsModule } from '@angular/material/chips';
import type { OwnControl } from '../../../core/widget/widget-options';
import { VESSEL_ICON_KEYS, vesselTypeLabel } from '../ais-icon-registry';

let nextId = 0;

/** The types of vessels that the radar hides, in the options of the widget: filter chips, a type chosen is hidden. */
@Component({
  selector: 'vessel-types-option',
  templateUrl: './vessel-types-option.component.html',
  styleUrl: './vessel-types-option.component.scss',
  imports: [MatChipsModule]
})
export class VesselTypesOptionComponent {
  public readonly field = input.required<FieldTree<string[]>>();

  protected readonly types = VESSEL_ICON_KEYS
    .filter(key => key !== 'vessel/self' && key !== 'vessel/unknown' && key !== 'vessel/spare')
    .map(key => ({ key, label: vesselTypeLabel(key) }));
  protected readonly lineId = `vessel-types-line-${nextId++}`;

  /** The types chosen; a saved one that has no chip stays. */
  protected choose(chosen: string[]): void {
    const shown = new Set<string>(this.types.map(type => type.key));
    this.field()().value.update(keys => [...keys.filter(key => !shown.has(key)), ...chosen]);
  }

}

export const VESSEL_TYPES: OwnControl = { control: VesselTypesOptionComponent };
