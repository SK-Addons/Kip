import { Component, computed, inject, input, output } from '@angular/core';
import type { FieldTree } from '@angular/forms/signals';
import { UnitsService } from '../../../core/data/units.service';
import type { PathSettings, PathSpec } from '../../../core/widget/widget-options';
import { ChoiceSelectComponent } from '../choice-select/choice-select.component';
import { NO_UNIT_NOTE, unitChoices } from '../choice-select/choices';

let nextId = 0;

/**
 * The display unit of a path, as a row: its name (`pathNames()`, told apart from the other rows'), its error or a note under it,
 * and the unit to choose at the end. Its rules are in `pathRules`.
 *
 * @example <path-unit [field]="form.paths.numericPath" [spec]="spec" name="BelowKeel" />
 */
@Component({
  selector: 'path-unit',
  templateUrl: './path-unit.component.html',
  styleUrl: './path-unit.component.scss',
  imports: [ChoiceSelectComponent]
})
export class PathUnitComponent {
  private readonly units = inject(UnitsService);

  public readonly field = input.required<FieldTree<PathSettings>>();
  /** What the widget says of the path. */
  public readonly spec = input.required<PathSpec>();
  /** What the row is named: the path's last part, or more of it where another row ends the same way. */
  public readonly name = input.required<string>();
  /** The unit the user has just chosen. */
  public readonly chosen = output<string>();

  protected readonly id = `path-unit-${nextId++}`;
  protected readonly path = computed(() => this.field().path().value() ?? '');
  protected readonly unitField = computed(() => this.field().convertUnitTo as FieldTree<string>);
  protected readonly error = computed(() => this.unitField()().errors()[0]?.message);
  /** None while the field is disabled: an unknown path would list every unit, at each key typed. */
  private readonly conversions = computed(() => this.unitField()().disabled() ? null : this.units.getConversionsForPath(this.path(), this.spec().numericUnitsOnly));
  protected readonly groups = computed(() => unitChoices(this.conversions()?.conversions ?? [], this.unitField()().value()));
  protected readonly note = computed(() => this.conversions()?.noUnit ? NO_UNIT_NOTE : '');
}
