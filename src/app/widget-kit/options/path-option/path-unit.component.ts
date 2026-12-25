import { Component, computed, inject, input } from '@angular/core';
import { FormField, type FieldTree } from '@angular/forms/signals';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { UnitsService } from '../../../core/data/units.service';
import type { PathSettings } from '../../../core/widget/widget-options';

let nextId = 0;

/**
 * The display unit of a path, as a row: the last part of the path, the whole path under it, and the unit to choose at
 * the end. An error of the unit takes the place of the path, so nothing moves. Its rules are in `pathRules`.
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
  protected readonly leaf = computed(() => this.path().split('.').pop());
  protected readonly unitField = computed(() => this.field().convertUnitTo as FieldTree<string>);
  protected readonly error = computed(() => this.unitField()().errors()[0]?.message);
  protected readonly unitGroups = computed(() => this.unitField()().disabled() ? [] : this.units.getConversionsForPath(this.path()).conversions);
}
