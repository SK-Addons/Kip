import { Component, computed, inject, input, output } from '@angular/core';
import { FormField, type FieldTree } from '@angular/forms/signals';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { UnitsService } from '../../../core/data/units.service';
import type { PathSettings } from '../../../core/widget/widget-options';

let nextId = 0;

/**
 * The display unit of a path, as a row: its name (`pathNames()`, told apart from the other rows'), its error under it,
 * and the unit to choose at the end. Its rules are in `pathRules`.
 *
 * @example <path-unit [field]="form.paths.numericPath" name="BelowKeel" />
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
  /** What the row is named: the path's last part, or more of it where another row ends the same way. */
  public readonly name = input.required<string>();
  /** The unit the user has just chosen. */
  public readonly chosen = output<string>();

  protected readonly id = `path-unit-${nextId++}`;
  protected readonly path = computed(() => this.field().path().value() ?? '');
  protected readonly unitField = computed(() => this.field().convertUnitTo as FieldTree<string>);
  protected readonly error = computed(() => this.unitField()().errors()[0]?.message);
  protected readonly unitGroups = computed(() => this.unitField()().disabled() ? [] : this.units.getConversionsForPath(this.path()).conversions);
}
