import { Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormField, type FieldTree } from '@angular/forms/signals';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatIconButton } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { isEqual } from 'lodash-es';
import { debounce, filter, merge, skip, tap, timer } from 'rxjs';
import { DataService } from '../../../core/data/data.service';
import { ISkBaseUnit, UnitsService } from '../../../core/data/units.service';
import type { PathSettings, PathSpec } from '../../../core/widget/widget-options';
import { NumberFieldDirective } from '../number-field/number-field.directive';
import { choosePath, hasUnitChoice, type PathChoice, sourcesOf, suitablePaths } from './path-rules';

/** How long the user stops typing before the path counts as chosen: a path can be the start of a longer one. */
const TYPING_MS = 350;
const UNITLESS: ISkBaseUnit = { unit: 'unitless', properties: { display: '(null)', quantity: 'Unitless', quantityDisplay: '(null)', description: '' } };

/**
 * The fields of a path in the options dialog: the Signal K path, its source, sample time and display unit. The form's
 * schema holds its rules (`pathRules`). What is around them, a card or a title, belongs to who shows them.
 *
 * @example <path-option [field]="form.paths.numericPath" [spec]="spec" [choice]="choice()" (chosen)="useMetadataOf($event)" />
 */
@Component({
  selector: 'path-option',
  templateUrl: './path-option.component.html',
  styleUrl: './path-option.component.scss',
  imports: [FormField, NumberFieldDirective, MatAutocompleteModule, MatFormFieldModule, MatIconButton, MatIconModule, MatInputModule, MatSelectModule]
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
  protected readonly unitField = computed(() => this.field().convertUnitTo as FieldTree<string>);
  protected readonly hasUnitChoice = computed(() => hasUnitChoice(this.needs()));
  private readonly signalKPath = computed(() => this.path().path);

  protected readonly unitFilters: ISkBaseUnit[] = [UNITLESS, ...[...this.units.skBaseUnits].sort((left, right) =>
    left.properties.quantity.localeCompare(right.properties.quantity) || left.properties.display.localeCompare(right.properties.display)
  )];
  // On its own, so that an edit of the path does not put the user's filter back to this one.
  private readonly configuredFilter = computed(() => this.unitFilters.find(item => item.unit === this.needs().pathSkUnitsFilter) ?? null);
  /** The unit that narrows the list of paths. The one of the widget's config until the user changes it. */
  protected readonly unitFilter = linkedSignal(() => this.configuredFilter());

  /** Whether the text of the field narrows the list. Not at first: a saved path would be the only one to choose. */
  private readonly narrowed = signal(false);
  protected readonly matchingPaths = computed(() => {
    const text = this.narrowed() ? (this.signalKPath() ?? '').toLowerCase() : '';
    const unit = this.unitFilter()?.unit;
    return suitablePaths(this.data, this.needs(), this.choice().ownOnly)
      .filter(item => !unit || (item.meta?.units || UNITLESS.unit) === unit)
      .filter(item => item.path.toLowerCase().includes(text));
  });
  protected readonly sources = computed(() => sourcesOf(this.data, this.signalKPath()));
  protected readonly unitGroups = computed(() => this.unitField()().disabled() ? [] : this.units.getConversionsForPath(this.signalKPath() ?? '').conversions);

  constructor() {
    const pathTyped = toObservable(this.signalKPath)
      .pipe(skip(1), tap(() => this.narrowed.set(true)), debounce(path => timer(path ? TYPING_MS : 0)));
    // Another option of the item can make a path suit that did not: it then takes its source.
    const needsChanged = toObservable(this.needs).pipe(skip(1), filter(() => !this.path().source));
    merge(pathTyped, needsChanged).pipe(takeUntilDestroyed()).subscribe(() => this.settle());
  }

  protected clear(): void {
    this.field().path().value.set('');
  }

  protected filterBy(unit: ISkBaseUnit | null): void {
    this.unitFilter.set(unit);
    this.narrowed.set(true);
  }

  private settle(): void {
    const settled = choosePath(this.path(), this.spec(), this.choice(), this.data, this.units);
    this.field()().value.set(settled);
    if (settled.source !== '') this.chosen.emit(settled);
  }
}
