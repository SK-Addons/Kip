import { Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormField, type FieldTree } from '@angular/forms/signals';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatIconButton } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { isEqual } from 'lodash-es';
import { DataService } from '../../../core/data/data.service';
import { dataKindOf, type IDataKind } from '../../../core/data/unit-list';
import { UnitsService } from '../../../core/data/units.service';
import type { IPathMetaData } from '../../../core/interfaces/app-interfaces';
import type { PathSettings, PathSpec } from '../../../core/widget/widget-options';
import { ChoiceItemComponent } from '../choice-item/choice-item.component';
import { ChoiceSelectComponent } from '../choice-select/choice-select.component';
import { OptionsGridComponent } from '../layout/options-grid/options-grid.component';
import { NumberFieldDirective } from '../number-field/number-field.directive';
import { chosenPath } from './chosen-path';
import { choosePath, hasNoData, isSuitable, NO_DATA, type PathChoice, suitablePaths } from './path-rules';
import { sourceField } from './path-sources';

/** What the filter of a widget calls a path without a unit. */
const NO_UNIT = 'unitless';

/**
 * The fields of a path in the options dialog: the Signal K path, then its source and sample time. Its display unit is
 * set apart, with the look of the widget (`path-unit`). The form's schema holds its rules (`pathRules`). What is around
 * them, a section or a title, belongs to who shows them.
 *
 * @example <path-option [field]="form.paths.numericPath" [spec]="spec" [choice]="choice()" (chosen)="useMetadataOf($event)" />
 */
@Component({
  selector: 'path-option',
  templateUrl: './path-option.component.html',
  styleUrl: './path-option.component.scss',
  imports: [ChoiceItemComponent, ChoiceSelectComponent, FormField, NumberFieldDirective, MatAutocompleteModule, MatFormFieldModule, MatIconButton, MatIconModule, MatInputModule, MatMenuModule, OptionsGridComponent]
})
export class PathOptionComponent {
  private readonly data = inject(DataService);
  private readonly units = inject(UnitsService);

  public readonly field = input.required<FieldTree<PathSettings>>();
  /** What the widget says of the path. */
  public readonly spec = input.required<PathSpec>();
  public readonly choice = input.required<PathChoice>();
  /** The user has just chosen a path with data; its settings, with the source and unit it took. */
  public readonly chosen = output<PathSettings>();

  /** The spec, new only when what it says changes: an item of a list gives a new object at each edit, and the paths are many to list again. */
  private readonly needs = computed(() => this.spec(), { equal: isEqual });
  protected readonly path = computed(() => this.field()().value());
  private readonly signalKPath = computed(() => this.path().path);

  /** What can be chosen, whatever its unit. */
  private readonly suitable = computed(() => {
    // The live data is no signal: looked up again at each key typed, for the paths that came since.
    this.signalKPath();
    return suitablePaths(this.data, this.needs(), this.choice().ownOnly);
  });
  // On its own, so that an edit of the path does not put the user's filter back to this one.
  private readonly configuredFilter = computed(() => this.needs().pathSkUnitsFilter ?? null);
  /** The Signal K unit that narrows the list of paths. The one of the widget's config until the user changes it. */
  protected readonly unitFilter = linkedSignal<string | null>(() => this.configuredFilter());
  protected readonly hasFilter = computed(() => this.needs().pathType === 'number' && !!this.needs().showPathSkUnitsFilter);
  protected readonly filterKind = computed(() => {
    const unit = this.unitFilter();
    return unit ? kindOf(unit).name : '';
  });
  /** The kinds of data that this boat has, by their unit in Signal K. */
  protected readonly kinds = computed(() => {
    const chosen = this.unitFilter();
    const units = new Set([...this.suitable().map(signalKUnitOf), ...(chosen ? [chosen] : [])]);
    return [...units].map(unit => ({ unit, ...kindOf(unit) })).sort((left, right) => left.name.localeCompare(right.name));
  });
  protected readonly hint = computed(() => {
    const { path } = this.path();
    if (path && hasNoData(this.data, path)) return NO_DATA;
    return this.spec().pathRequired === false ? 'Leave blank to disable this path.' : '';
  });

  /** Whether the text of the field narrows the list. Not at first: a saved path would be the only one to choose. */
  protected readonly narrowed = signal(false);
  /** Whether the path comes from the list, and not from the keyboard. */
  protected readonly picked = signal(false);
  protected readonly matchingPaths = computed(() => {
    const text = this.narrowed() ? (this.signalKPath() ?? '').toLowerCase() : '';
    const unit = this.unitFilter();
    return this.suitable()
      .filter(item => !unit || signalKUnitOf(item) === unit)
      .filter(item => item.path.toLowerCase().includes(text));
  });
  protected readonly source = computed(() => {
    const { path, source, convertUnitTo } = this.path();
    return sourceField(this.data, path, source, convertUnitTo, this.units);
  });

  constructor() {
    chosenPath(this.signalKPath, this.picked).pipe(takeUntilDestroyed()).subscribe(() => this.settle());
  }

  protected clear(): void {
    this.field().path().value.set('');
  }

  protected filterBy(unit: string | null): void {
    this.unitFilter.set(unit);
    this.narrowed.set(true);
  }

  private settle(): void {
    const settled = choosePath(this.path(), this.spec(), this.data, this.units);
    this.field()().value.set(settled);
    if (settled.path && isSuitable(this.data, settled.path, this.spec(), this.choice().ownOnly)) this.chosen.emit(settled);
  }
}

/** The unit of a path in Signal K. */
function signalKUnitOf({ meta }: IPathMetaData): string {
  return meta?.units || NO_UNIT;
}

function kindOf(unit: string): IDataKind {
  return dataKindOf(unit === NO_UNIT ? null : unit);
}
