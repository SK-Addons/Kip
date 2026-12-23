import { Component, computed, inject, input, type OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { disabled, FormField, type FieldTree, required, type SchemaPath, type SchemaPathTree, validate } from '@angular/forms/signals';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatIconButton } from '@angular/material/button';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { DataService } from '../../../core/data/data.service';
import { UnitsService } from '../../../core/data/units.service';
import type { OwnControl, PathSpec } from '../../../core/widget/widget-options';
import { OPTIONS_FORM } from '../../../widget-kit/options/option-kinds';
import { chosenPath } from '../../../widget-kit/options/path-option/chosen-path';
import { isSuitable, sourcesOf, suitablePaths, UNKNOWN_PATH } from '../../../widget-kit/options/path-option/path-rules';

const CHARTED: PathSpec = { pathType: 'number' };

/** The path that the chart draws, with its source and its unit, in the options of the widget. */
@Component({
  selector: 'dataset-option',
  templateUrl: './dataset-option.component.html',
  styleUrl: './dataset-option.component.scss',
  imports: [FormField, MatAutocompleteModule, MatCheckbox, MatFormFieldModule, MatIconButton, MatIconModule, MatInputModule, MatSelectModule]
})
export class DatasetOptionComponent implements OnInit {
  private readonly data = inject(DataService);
  private readonly units = inject(UnitsService);
  private readonly form = inject(OPTIONS_FORM).form;

  public readonly field = input.required<FieldTree<string>>();

  protected readonly ownPaths = this.form.filterSelfPaths as FieldTree<boolean>;
  protected readonly source = this.form.datachartSource as FieldTree<string | null>;
  protected readonly unit = this.form.convertUnitTo as FieldTree<string | null>;

  private readonly path = computed(() => this.field()().value() ?? '');
  /** Whether the text of the field narrows the list. Not at first: a saved path would be the only one to choose. */
  protected readonly narrowed = signal(false);
  /** Whether the path comes from the list, and not from the keyboard. */
  protected readonly picked = signal(false);
  protected readonly matchingPaths = computed(() => {
    const text = this.narrowed() ? this.path().toLowerCase().trim() : '';
    return suitablePaths(this.data, CHARTED, this.ownPaths().value()).filter(item => item.path.toLowerCase().includes(text));
  });
  protected readonly sources = computed(() => sourcesOf(this.data, this.path()));
  protected readonly unitGroups = computed(() => this.unit().disabled() ? [] : this.units.getConversionsForPath(this.path()).conversions);

  constructor() {
    chosenPath(this.path, this.picked).pipe(takeUntilDestroyed()).subscribe(path => this.settle(path));
  }

  ngOnInit(): void {
    // The source saved may be gone since: a path with one source has no other to choose.
    if (this.sources()[0] === 'default') this.source().value.set('default');
  }

  protected clear(): void {
    this.field()().value.set('');
  }

  /** A path just chosen: its only source is taken, and the user picks its unit. */
  private settle(path: string): void {
    const sources = path && isSuitable(this.data, path, CHARTED, this.ownPaths().value()) ? sourcesOf(this.data, path) : [];
    const source = this.source().value();
    if (sources.length === 1) this.source().value.set('default');
    else if (!source || !sources.includes(source)) this.source().value.set(null);
    this.unit().value.set(null);
  }
}

export const DATASET: OwnControl = {
  control: DatasetOptionComponent,
  rules: (path: SchemaPathTree<string | null>, config) => {
    const data = inject(DataService);
    validate(path, ({ value, valueOf }) => {
      if (!value()) return { kind: 'required', message: 'Path is required. Please enter a valid Signal K path.' };
      return isSuitable(data, value() as string, CHARTED, valueOf(config.filterSelfPaths as SchemaPath<boolean>)) ? undefined : UNKNOWN_PATH;
    });
    required(config.datachartSource as SchemaPath<string | null>, { message: 'Source is required.' });
    required(config.convertUnitTo as SchemaPath<string | null>, { message: 'Display Format is required.' });
    for (const setting of [config.datachartSource, config.convertUnitTo] as SchemaPath<string | null>[]) {
      disabled(setting, { when: ({ stateOf }) => stateOf(path).invalid() });
    }
  }
};
