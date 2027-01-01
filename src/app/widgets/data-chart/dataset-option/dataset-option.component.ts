import { Component, computed, inject, input, type OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { disabled, FormField, type FieldTree, required, type SchemaPathTree, validate } from '@angular/forms/signals';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatIconButton } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { DataService } from '../../../core/data/data.service';
import { UnitsService } from '../../../core/data/units.service';
import type { WidgetConfig } from '../../../core/widget/widget-config';
import type { OwnControl, PathSpec } from '../../../core/widget/widget-options';
import type { DataChartConfig } from '../widget-data-chart.config';
import { ChoiceItemComponent } from '../../../widget-kit/options/choice-item/choice-item.component';
import { ChoiceSelectComponent } from '../../../widget-kit/options/choice-select/choice-select.component';
import { NO_UNIT_NOTE, unitChoices } from '../../../widget-kit/options/choice-select/choices';
import { OptionsGridComponent } from '../../../widget-kit/options/layout/options-grid/options-grid.component';
import { OPTIONS_FORM } from '../../../widget-kit/options/option-kinds';
import { chosenPath } from '../../../widget-kit/options/path-option/chosen-path';
import { AUTOMATIC, choosePath, hasNoData, NO_DATA, openUnit, pathError, suitablePaths } from '../../../widget-kit/options/path-option/path-rules';
import { sourceField } from '../../../widget-kit/options/path-option/path-sources';

const CHARTED: PathSpec = { pathType: 'number' };

/** The path that the chart draws, with its source and its unit, in the options of the widget. */
@Component({
  selector: 'dataset-option',
  templateUrl: './dataset-option.component.html',
  styleUrl: './dataset-option.component.scss',
  imports: [ChoiceItemComponent, ChoiceSelectComponent, FormField, MatAutocompleteModule, MatFormFieldModule, MatIconButton, MatIconModule, MatInputModule, OptionsGridComponent]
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
  protected readonly sourceField = computed(() => sourceField(this.data, this.path(), this.source().value(), this.unit().value(), this.units));
  // A chart draws numbers: not the units that write a text, such as those of a position.
  private readonly conversions = computed(() => this.unit().disabled() ? null : this.units.getConversionsForPath(this.path(), true));
  protected readonly unitGroups = computed(() => unitChoices(this.conversions()?.conversions ?? [], this.unit().value()));
  protected readonly unitHint = computed(() => this.conversions()?.noUnit ? NO_UNIT_NOTE : undefined);
  protected readonly hint = computed(() => this.path() && hasNoData(this.data, this.path()) ? NO_DATA : '');

  constructor() {
    chosenPath(this.path, this.picked).pipe(takeUntilDestroyed()).subscribe(path => this.settle(path));
  }

  ngOnInit(): void {
    this.source().value.update(source => source || AUTOMATIC);
    this.unit().value.update(unit => openUnit(this.path(), unit, this.data, this.units, true) || null);
  }

  protected clear(): void {
    this.field()().value.set('');
  }

  /** A path just chosen takes its own unit, and keeps its source when it still has it. */
  private settle(path: string): void {
    const { source, convertUnitTo } = choosePath(
      { path, source: this.source().value(), sampleTime: 0, convertUnitTo: this.unit().value() ?? '' }, CHARTED, this.data, this.units, true);
    this.source().value.set(source);
    this.unit().value.set(convertUnitTo || null);
  }
}

export const DATASET: OwnControl = {
  control: DatasetOptionComponent,
  choosesPath: true,
  rules: (path: SchemaPathTree<string | null>, config: SchemaPathTree<DataChartConfig>, saved?: WidgetConfig) => {
    const data = inject(DataService);
    const opened = saved && { path: saved.datachartPath ?? null, canWait: true };
    validate(path, ({ value, valueOf }) => pathError(data, value(), CHARTED, { ownOnly: valueOf(config.filterSelfPaths), publishedOnly: true }, opened));
    required(config.convertUnitTo, { message: 'Display Format is required.' });
    for (const setting of [config.datachartSource, config.convertUnitTo]) {
      disabled(setting, { when: ({ stateOf, valueOf }) => stateOf(path).invalid() || hasNoData(data, valueOf(path)) });
    }
  }
};
