import { Component, computed, effect, inject, input, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { upperFirst } from 'lodash-es';
import { applyEach, FormField, type FieldTree, min, type SchemaPath, type SchemaPathTree } from '@angular/forms/signals';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { trackedDeviceIds } from '../../../core/utils/tracked-devices.util';
import type { OwnControl } from '../../../core/widget/widget-options';
import { discoveredDevices } from '../../../widget-kit/options/devices-option/discovered-devices';
import { NumberFieldDirective } from '../../../widget-kit/options/number-field/number-field.directive';
import type { SolarChargerConfig, SolarOptionConfig } from '../widget-solar-charger.config';
import { OPTIONS_FORM } from '../../../widget-kit/options/option-kinds';

type Ratings = Record<string, SolarOptionConfig>;

/** The rated power of the array of each charger that the widget shows, in the options of the widget. */
@Component({
  selector: 'array-ratings-option',
  templateUrl: './array-ratings-option.component.html',
  styleUrl: './array-ratings-option.component.scss',
  imports: [FormField, MatFormFieldModule, MatInputModule, NumberFieldDirective]
})
export class ArrayRatingsOptionComponent {
  private readonly options = inject(OPTIONS_FORM);
  private readonly discovered = toSignal(discoveredDevices()('electrical.solar'), { initialValue: [] });

  public readonly field = input.required<FieldTree<Ratings>>();

  /** The chargers chosen, or all those known. */
  private readonly ids = computed(() => {
    const chosen = trackedDeviceIds((this.options.form().value() as SolarChargerConfig).solarCharger.trackedDevices);
    return chosen.length ? chosen : [...new Set([...Object.keys(this.field()().value()), ...this.discovered()])].sort();
  });
  protected readonly ratings = computed(() => {
    const fields = this.field();
    const values = fields().value();
    return this.ids().filter(id => values[id]).map(id => ({
      id, name: upperFirst(id), field: fields[id].arrayRatedPowerW as FieldTree<number | null>
    }));
  });

  constructor() {
    // A charger needs its entry in the config before the form has a field for it.
    effect(() => {
      const ids = this.ids();
      untracked(() => {
        const missing = ids.filter(id => !this.field()().value()[id]);
        if (missing.length) {
          this.field()().value.update(ratings => ({ ...ratings, ...Object.fromEntries(missing.map(id => [id, { arrayRatedPowerW: null }])) }));
        }
      });
    });
  }
}

export const ARRAY_RATINGS: OwnControl = {
  control: ArrayRatingsOptionComponent,
  rules: (field: SchemaPath<Ratings>, config: SchemaPathTree<SolarChargerConfig>) => applyEach(field, charger =>
    min((charger as unknown as SchemaPathTree<SolarOptionConfig>).arrayRatedPowerW, ({ valueOf, pathKeys }) => {
      // The user cannot correct the rating of a charger that is not shown.
      const chosen = trackedDeviceIds(valueOf(config.solarCharger).trackedDevices);
      return !chosen.length || chosen.includes(pathKeys().at(-2) as string) ? 0 : undefined;
    }, { message: 'Enter a number of at least 0.' }))
};
