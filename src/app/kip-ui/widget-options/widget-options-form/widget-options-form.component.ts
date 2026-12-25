import { NgTemplateOutlet } from '@angular/common';
import { afterNextRender, Component, computed, inject, InjectionToken, Injector, type Signal, signal } from '@angular/core';
import { isEqual } from 'lodash-es';
import { FormField, form, type FieldTree, type SchemaPath, type SchemaPathTree } from '@angular/forms/signals';
import { ErrorStateMatcher } from '@angular/material/core';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatTabsModule } from '@angular/material/tabs';
import { ConfigService } from '../../../core/config/config.service';
import { DataService } from '../../../core/data/data.service';
import { UnitsService } from '../../../core/data/units.service';
import type { IWidgetPath } from '../../../core/interfaces/widgets-interface';
import type { WidgetConfig } from '../../../core/widget/widget-config';
import type { WidgetConfigFile } from '../../../core/widget/widget-definition';
import { resolvedConfig, savedConfig } from '../../../core/widget/widget-paths';
import { normalizeDeviceSelections } from '../../../core/utils/tracked-devices.util';
import { flatOptions, type ListItem, type ListOption, listOptions, type OptionGroup, type OptionHint, type PathSettings, valueAt, type WidgetOption, type WidgetOptions } from '../../../core/widget/widget-options';
import { InvalidErrorStateMatcher } from '../../../widget-kit/options/invalid-error-state-matcher';
import { OptionsGridComponent } from '../../../widget-kit/options/layout/options-grid/options-grid.component';
import { OptionsSectionComponent } from '../../../widget-kit/options/layout/options-section/options-section.component';
import { ListOptionComponent } from '../../../widget-kit/options/list-option/list-option.component';
import { listRules, openItems } from '../../../widget-kit/options/list-option/list-rules';
import { PathOptionComponent } from '../../../widget-kit/options/path-option/path-option.component';
import { hasUnitChoice, type PathChoice, openPath, pathRules } from '../../../widget-kit/options/path-option/path-rules';
import { PathUnitComponent } from '../../../widget-kit/options/path-option/path-unit.component';
import { fieldOf, OPTIONS_FORM, type OptionsForm, sectionRules, widgetOptionRules } from '../../../widget-kit/options/option-kinds';
import { WidgetOptionComponent } from '../../../widget-kit/options/widget-option/widget-option.component';
import { standardOptions } from './standard-options';
import type { DialogShellContent } from '../../shared/dialog-shell/dialog-shell.component';

export { loadOwnControls } from '../../../widget-kit/options/option-kinds';
export { hasOptions } from './has-options';

/** What the options form edits. */
export interface WidgetOptionsFormData {
  /** The config to edit. */
  config: WidgetConfig;
  /**
   * The widget's `.config.ts`: the keys of its `DEFAULT_CONFIG` give the standard options, its `OPTIONS` the others, and its
   * `PATHS` describe its paths.
   */
  widget: WidgetConfigFile;
}
/** The config and the widget the options form edits, given by whoever shows the form. */
export const WIDGET_OPTIONS_FORM_DATA = new InjectionToken<WidgetOptionsFormData>('WIDGET_OPTIONS_FORM_DATA');

/** The config as the form edits it: its paths by key. */
type DialogConfig = WidgetConfig & { paths: Record<string, IWidgetPath> };

/** A line of a section: a hint, or an option or a list with its field. */
type DisplayRow = OptionHint
  | { kind: 'option'; option: WidgetOption; field: FieldTree<unknown> }
  | { kind: 'list'; option: ListOption; field: FieldTree<ListItem[]> };

/**
 * A block of the Display tab, or of a tab of the widget: a group of the widget as a section, or the options between
 * groups, without a title.
 */
interface DisplayBlock {
  /** The group, when the block is one. */
  group?: OptionGroup;
  /** The field of the group's checkbox. */
  checkbox?: FieldTree<boolean>;
  rows: DisplayRow[];
  invalid: Signal<boolean>;
  shown: Signal<boolean>;
  disabled: Signal<boolean>;
}

/**
 * The options form of a widget, built from the standard options its `DEFAULT_CONFIG` has, what the widget declares
 * (`WidgetOptions`) and its paths (`PATHS`). It is the body of the dialog shell, whose Save calls `submit()`: the dialog
 * then closes with the new config, as it is saved (`savedConfig()`). It knows no widget: a new option needs nothing here.
 */
@Component({
  selector: 'widget-options-form',
  templateUrl: './widget-options-form.component.html',
  styleUrl: './widget-options-form.component.scss',
  imports: [
    FormField, ListOptionComponent, MatCheckboxModule, MatIconModule, MatTabsModule, NgTemplateOutlet, OptionsGridComponent,
    OptionsSectionComponent, PathOptionComponent, PathUnitComponent, WidgetOptionComponent
  ],
  providers: [
    { provide: ErrorStateMatcher, useClass: InvalidErrorStateMatcher },
    { provide: OPTIONS_FORM, useExisting: WidgetOptionsFormComponent }
  ],
  host: { '(pointerdown)': 'onFirstTouch()', '(keydown)': 'onFirstTouch()' }
})
export class WidgetOptionsFormComponent implements OptionsForm, DialogShellContent {
  protected readonly dialog = inject(WIDGET_OPTIONS_FORM_DATA);
  private readonly dialogRef = inject<MatDialogRef<unknown, WidgetConfig>>(MatDialogRef);
  private readonly data = inject(DataService);
  private readonly units = inject(UnitsService);
  private readonly settings = inject(ConfigService);

  private readonly options = this.dialog.widget.OPTIONS ?? [];
  private readonly config = signal(resolvedConfig(this.dialog.widget, this.dialog.config) as DialogConfig);
  /** The paths the user can configure; the others belong to the widget's code. */
  private readonly pathKeys = Object.entries(this.config().paths ?? {})
    .filter(([, path]) => path.isPathConfigurable !== false)
    .map(([key]) => key);
  private readonly standard = standardOptions(this.dialog.widget.DEFAULT_CONFIG);
  protected readonly pathChoice = computed<PathChoice>(() => ({
    ownOnly: this.config().filterSelfPaths ?? false,
    publishedOnly: !this.settings.disablePathValidation()
  }), { equal: (a, b) => a.ownOnly === b.ownOnly && a.publishedOnly === b.publishedOnly });

  public readonly form = form(this.config, config => {
    widgetOptionRules(config, [...this.standard, ...flatOptions(this.options)]);
    sectionRules(config, this.options);
    for (const key of this.pathKeys) {
      const path = config.paths[key] as SchemaPathTree<IWidgetPath>;
      pathRules(path as SchemaPathTree<PathSettings>, valueOf => valueOf(path as SchemaPath<IWidgetPath>), this.pathChoice, this.data);
    }
    for (const list of listOptions(this.options)) {
      listRules(valueAt<SchemaPath<ListItem[]>>(config, list.key), list, this.pathChoice, this.data);
    }
  });

  /** The Display tab: Appearance (the standard options), then the widget's options; Units comes last (`unitPaths`). */
  protected readonly blocks = [
    ...(this.standard.length ? [this.sectionOf({ kind: 'group', label: 'Appearance', options: this.standard } as OptionGroup)] : []),
    ...this.blocksOf(this.options.filter(item => item.kind !== 'list' && item.kind !== 'tab'))
  ];
  protected readonly tabs = this.options.filter(item => item.kind === 'tab').map(({ label, options, shownWhen }) => {
    const blocks = this.blocksOf(options);
    return {
      label, blocks,
      invalid: computed(() => blocks.some(block => block.invalid())),
      shown: computed(() => shownWhen?.(this.config()) ?? true)
    };
  });
  /** The lists that have a tab of their own. */
  protected readonly lists = this.options.filter(item => item.kind === 'list').map(option => this.listOf(option));
  /**
   * The paths the user sets, each with the fields of its card in the Data tab (path, source, sample time) and the one of
   * its unit, which is in Display.
   */
  protected readonly pathFields = this.pathKeys.map(key => {
    const field = this.form.paths[key] as FieldTree<IWidgetPath>;
    const settings = [field.path, field.source, field.sampleTime] as FieldTree<unknown>[];
    return { key, field, settings, invalid: computed(() => settings.some(setting => setting().invalid())), unit: field.convertUnitTo as FieldTree<unknown> };
  });
  /** The paths whose display unit the user chooses now: those with a unit to choose, once chosen and while shown. */
  protected readonly unitPaths = computed(() => this.pathFields.filter(({ field }) => {
    const path = field().value();
    return hasUnitChoice(path) && !!path.path && !field().hidden();
  }));
  protected readonly unitsInvalid = computed(() => this.unitPaths().some(({ unit }) => unit().invalid()));
  protected readonly displayInvalid = computed(() => this.blocks.some(block => block.invalid()) || this.unitsInvalid());
  protected readonly ownPathsField = 'filterSelfPaths' in this.dialog.widget.DEFAULT_CONFIG ? this.form.filterSelfPaths as FieldTree<boolean> : undefined;
  protected readonly pathsInvalid = computed(() => this.pathFields.some(({ invalid }) => invalid()));
  /** The fields of each tab, in the order of the tabs: Display, the lists, the widget's tabs, Data, hidden ones included. */
  private readonly tabFields: { shown: () => boolean; fields: FieldTree<unknown>[] }[] = [
    { shown: () => true, fields: [...this.blocks.flatMap(({ rows }) => fieldsOf(rows)), ...this.pathFields.map(({ unit }) => unit)] },
    ...this.lists.map(({ field }) => ({ shown: () => true, fields: [field as FieldTree<unknown>] })),
    ...this.tabs.map(({ blocks, shown }) => ({ shown, fields: blocks.flatMap(({ rows }) => fieldsOf(rows)) })),
    ...(this.pathFields.length ? [{ shown: () => true, fields: this.pathFields.flatMap(({ settings }) => settings) }] : [])
  ];
  /** The tab shown: Data when a path the widget needs is not set yet, as when it is added; Save with an error opens the tab of the first one. */
  protected readonly selectedTab = signal(this.pathFields.some(({ field }) => isMissing(field().value())) ? this.tabFields.filter(tab => tab.shown()).length - 1 : 0);
  private readonly injector = inject(Injector);
  /**
   * The config when the user first touched the form: what `dirty` compares with. Taken then, not when the form opens, so
   * what the form and its controls set up on their own counts as no change.
   */
  private readonly before = signal<DialogConfig | null>(null);
  /** The user changed something, typed or done with a button (an item added, a path picked): the dialog asks before losing it. */
  public readonly dirty = computed(() => {
    const before = this.before();
    return !!before && !isEqual(this.config(), before);
  });

  constructor() {
    for (const { field } of this.pathFields) {
      field().value.update(path => openPath(path, path, this.pathChoice(), this.data));
    }
    for (const { option, field } of listOptions(this.options).map(list => this.listOf(list))) {
      field().value.update(items => openItems(items, option, this.pathChoice(), this.data));
    }
  }

  /** The blocks of a tab: each group is a section; the options between groups make a block without a title. */
  private blocksOf(items: WidgetOptions): DisplayBlock[] {
    const blocks: DisplayBlock[] = [];
    let loose: DisplayRow[] = [];
    const endLoose = (): void => {
      if (loose.length) blocks.push(blockOf(loose));
      loose = [];
    };
    for (const item of items) {
      if (item.kind === 'tab') continue;
      if (item.kind === 'group') {
        endLoose();
        blocks.push(this.sectionOf(item));
      } else {
        loose.push(this.rowOf(item));
      }
    }
    endLoose();
    return blocks;
  }

  private sectionOf(group: OptionGroup): DisplayBlock {
    const { enabledWhen, shownWhen } = group;
    return {
      ...blockOf(group.options.map(option => this.rowOf(option))),
      group,
      checkbox: group.key ? valueAt<FieldTree<boolean>>(this.form, group.key) : undefined,
      shown: computed(() => shownWhen?.(this.config()) ?? true),
      disabled: computed(() => !(enabledWhen?.(this.config()) ?? true))
    };
  }

  private rowOf(item: OptionHint | ListOption | WidgetOption): DisplayRow {
    switch (item.kind) {
      case 'hint': return item;
      case 'list': return { kind: 'list', ...this.listOf(item) };
      default: return { kind: 'option', option: item, field: fieldOf(this.form, item) };
    }
  }

  private listOf(option: ListOption): { option: ListOption; field: FieldTree<ListItem[]> } {
    return { option, field: fieldOf(this.form, option) as FieldTree<ListItem[]> };
  }

  /** The part of a path that `path-option` edits: the rest of it is the widget's. */
  protected settingsOf(path: FieldTree<IWidgetPath>): FieldTree<PathSettings> {
    return path as unknown as FieldTree<PathSettings>;
  }

  /** The label and the scale of the widget follow the metadata of the path just chosen. */
  protected useMetadataOf(path: PathSettings): void {
    const meta = this.data.getPathMeta(path.path ?? '');
    if (!meta) return;
    this.config.update(config => {
      const next = { ...config };
      if (meta.displayName && config.displayName !== undefined) next.displayName = meta.displayName;
      if (meta.displayScale && config.displayScale) {
        const { lower, upper, type, power } = meta.displayScale;
        const inUnit = (value: number): number => this.units.convertToUnit(path.convertUnitTo ?? '', value) as number;
        next.displayScale = {
          ...config.displayScale,
          ...(lower != null && { lower: inUnit(lower) }),
          ...(upper != null && { upper: inUnit(upper) }),
          ...(type != null && { type }),
          ...(power != null && { power })
        };
      }
      return next;
    });
  }

  /** The first press or key of the user in the form. */
  protected onFirstTouch(): void {
    if (!this.before()) this.before.set(structuredClone(this.config()));
  }

  /**
   * Saves, from the shell's Save or the Enter key: the dialog closes with the new config. With an error, it opens the tab
   * of the first one, in the order of the dialog, and puts the focus on its field instead.
   */
  public submit(): void {
    if (this.form().invalid()) {
      this.showFirstError();
      return;
    }
    const config = structuredClone(this.config());
    normalizeDeviceSelections(config);
    this.dialogRef.close(savedConfig(this.dialog.widget, config));
  }

  private showFirstError(): void {
    const shownTabs = this.tabFields.filter(tab => tab.shown()).map(({ fields }) => fields);
    const tab = shownTabs.findIndex(fields => fields.some(field => field().invalid()));
    const field = shownTabs[tab]?.find(candidate => candidate().invalid());
    // The field with the error: itself, or the item or setting in error inside it (a list, an own control); or any field in
    // error, should one be in no tab.
    const leaf = field
      ? (field().errors().length ? field : field().errorSummary()[0]?.fieldTree ?? field)
      : this.form().errorSummary()[0]?.fieldTree;
    if (tab >= 0) this.selectedTab.set(tab);
    if (leaf) afterNextRender(() => leaf().focusBoundControl(), { injector: this.injector });
  }
}

function blockOf(rows: DisplayRow[]): DisplayBlock {
  return {
    rows,
    invalid: computed(() => rows.some(row => 'field' in row && row.field().invalid())),
    shown: signal(true),
    disabled: signal(false)
  };
}

/** A path that the widget needs, not set. */
function isMissing(path: IWidgetPath): boolean {
  return path.pathRequired !== false && !path.path;
}

function fieldsOf(rows: readonly DisplayRow[]): FieldTree<unknown>[] {
  return rows.flatMap(row => ('field' in row ? [row.field as FieldTree<unknown>] : []));
}
