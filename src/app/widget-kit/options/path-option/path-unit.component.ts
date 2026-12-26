import { Component, computed, inject, input } from '@angular/core';
import { FormField, type FieldTree } from '@angular/forms/signals';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { UnitsService } from '../../../core/data/units.service';
import type { PathSettings } from '../../../core/widget/widget-options';

let nextId = 0;

/**
 * The display unit of a path, as a row: the last part of the path as its name, with a capital ("belowKeel" → "BelowKeel"),
 * its error under it, and the unit to choose at the end. The whole path is its title and the select's description, not
 * shown. Its rules are in `pathRules`.
 *
 * @example <path-unit [field]="form.paths.numericPath" />
 */
@Component({
  selector: 'path-unit',
  templateUrl: './path-unit.component.html',
  styleUrl: './path-unit.component.scss',
  imports: [FormField, MatFormFieldModule, MatSelectModule]
})
export class PathUnitComponent {
  private readonly units = inject(UnitsService);

  public readonly field = input.required<FieldTree<PathSettings>>();

  protected readonly id = `path-unit-${nextId++}`;
  protected readonly path = computed(() => this.field().path().value() ?? '');
  protected readonly leaf = computed(() => {
    const leaf = this.path().split('.').pop() ?? '';
    return leaf.charAt(0).toUpperCase() + leaf.slice(1);
  });
  protected readonly unitField = computed(() => this.field().convertUnitTo as FieldTree<string>);
  protected readonly error = computed(() => this.unitField()().errors()[0]?.message);
  protected readonly unitGroups = computed(() => this.unitField()().disabled() ? [] : this.units.getConversionsForPath(this.path()).conversions);
}
