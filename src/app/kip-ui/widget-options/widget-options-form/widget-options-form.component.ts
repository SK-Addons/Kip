import { NgTemplateOutlet } from '@angular/common';
import { afterNextRender, Component, computed, inject, InjectionToken, Injector, type Signal, signal, type WritableSignal } from '@angular/core';
import { FormField, form, type FieldTree, type SchemaPath, type SchemaPathTree } from '@angular/forms/signals';
import { MatButton } from '@angular/material/button';
import { ErrorStateMatcher } from '@angular/material/core';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatDialogRef } from '@angular/material/dialog';
import { MatTabsModule } from '@angular/material/tabs';
import { defaults } from 'lodash-es';
import { ConfigService } from '../../../core/config/config.service';
import { DataService } from '../../../core/data/data.service';
import { UnitsService } from '../../../core/data/units.service';
import type { IWidgetPath } from '../../../core/interfaces/widgets-interface';
import type { WidgetConfig } from '../../../core/widget/widget-config';
import type { WidgetConfigFile } from '../../../core/widget/widget-definition';
import { type PathDescription, resolvedConfig, savedConfig, withSuggestedPaths } from '../../../core/widget/widget-paths';
import { normalizeDeviceSelections } from '../../../core/utils/tracked-devices.util';
import { flatOptions, inSectionOrder, type ListItem, type ListOption, listOptions, type OptionGroup, type PathSettings, sectionTitle, valueAt, type WidgetOption, type WidgetOptions } from '../../../core/widget/widget-options';
import { InvalidErrorStateMatcher } from '../../../widget-kit/options/invalid-error-state-matcher';
import { ErrorLabelComponent } from '../../../widget-kit/options/layout/error-label/error-label.component';
import { OptionsGridComponent } from '../../../widget-kit/options/layout/options-grid/options-grid.component';
import { OptionsSectionComponent } from '../../../widget-kit/options/layout/options-section/options-section.component';
import { ListOptionComponent } from '../../../widget-kit/options/list-option/list-option.component';
import { listRules, openItems } from '../../../widget-kit/options/list-option/list-rules';
import { PathOptionComponent } from '../../../widget-kit/options/path-option/path-option.component';
import { hasUnitChoice, isWaiting, type OpenedPath, type PathChoice, openPath, pathRules } from '../../../widget-kit/options/path-option/path-rules';
import { PathUnitComponent } from '../../../widget-kit/options/path-option/path-unit.component';
import { pathNames } from '../../../widget-kit/options/path-option/path-names';
import { choosesPath, fieldOf, hiddenUnlessShown, OPTIONS_FORM, type OptionsForm, sectionRules, widgetOptionRules } from '../../../widget-kit/options/option-kinds';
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
  /** The widget is being added: the form opens on Data, where its paths are chosen. */
  adding?: boolean;
}
/** The config and the widget the options form edits, given by whoever shows the form. */
export const WIDGET_OPTIONS_FORM_DATA = new InjectionToken<WidgetOptionsFormData>('WIDGET_OPTIONS_FORM_DATA');

/** The config as the form edits it: its paths by key. */
type DialogConfig = WidgetConfig & { paths: Record<string, IWidgetPath> };

/** A line of a section: an option or a list, with its field. */
type DisplayRow = { kind: 'option'; option: WidgetOption; field: FieldTree<unknown>; shown: Signal<boolean> }
  | ({ kind: 'list'; shown: Signal<boolean> } & ListBlock);

/** A list of items, and the id of the item open in it. */
interface ListBlock {
  option: ListOption;
  field: FieldTree<ListItem[]>;
  open: WritableSignal<string | null>;
}

/**
 * A block of the Display tab, or of a tab of the widget: a group of the widget as a section, or the options between
 * groups, without a title.
 */
interface DisplayBlock {
  rows: DisplayRow[];
  invalid: Signal<boolean>;
  /** A widget's own control chooses a path in it, shown: Restrict to own vessel comes right after it, as in Data. */
  ownPaths: Signal<boolean>;
  /** The section, when the block is a group. */
  section?: {
    group: SectionSpec;
    /** Its title: the group's own, or KIP's for a shared section. */
    title: string;
    /** The field of the group's checkbox. */
    checkbox?: FieldTree<boolean>;
    shown: Signal<boolean>;
    disabled: Signal<boolean>;
  };
}

/** What a section shows: a group of the widget, or one of KIP's own (Appearance), whose options may be standard ones. */
type SectionSpec = Omit<OptionGroup, 'kind' | 'options'> & { options: readonly (WidgetOption | ListOption)[] };
/** An item of a tab: what the widget declares, or a section of KIP's own (Appearance, with the standard options). */
type TabItem = WidgetOptions[number] | (SectionSpec & { kind: 'group' });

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
    ErrorLabelComponent, MatButton, FormField, ListOptionComponent, MatSlideToggleModule, MatTabsModule, NgTemplateOutlet, OptionsGridComponent,
    OptionsSectionComponent, PathOptionComponent, PathUnitComponent, WidgetOptionComponent
  ],
  providers: [
    { provide: ErrorStateMatcher, useClass: InvalidErrorStateMatcher },
    { provide: OPTIONS_FORM, useExisting: WidgetOptionsFormComponent }
  ]
})
export class WidgetOptionsFormComponent implements OptionsForm, DialogShellContent {
  protected readonly dialog = inject(WIDGET_OPTIONS_FORM_DATA);
  private readonly dialogRef = inject<MatDialogRef<unknown, WidgetConfig>>(MatDialogRef);
  private readonly data = inject(DataService);
  private readonly units = inject(UnitsService);
  private readonly settings = inject(ConfigService);

  private readonly options = this.dialog.widget.OPTIONS ?? [];
  private readonly listBlocks = new Map<ListOption, ListBlock>();
  /** The config as the form opened it. */
  private readonly opened = this.openedConfig();
  private readonly config = signal(this.opened);
  /** The paths the user can configure; the others belong to the widget's code. */
  private readonly pathKeys = Object.entries(this.config().paths ?? {})
    .filter(([, path]) => path.isPathConfigurable !== false)
    .map(([key]) => key);
  /** What each path was when the form opened. */
  private readonly openedPaths: ReadonlyMap<string, OpenedPath> = new Map(
    this.pathKeys.map(key => [key, { path: this.opened.paths[key].path, canWait: this.canWait(key) }]));
  /** The unit the ends of the scale are in: the one of the path, when the widget has only one. */
  private scaleUnit = '';
  private readonly standard = standardOptions(this.dialog.widget.DEFAULT_CONFIG);
  protected readonly pathChoice = computed<PathChoice>(() => ({
    ownOnly: this.config().filterSelfPaths ?? false,
    publishedOnly: !this.settings.disablePathValidation()
  }), { equal: (a, b) => a.ownOnly === b.ownOnly && a.publishedOnly === b.publishedOnly });

  public readonly form = form(this.config, config => {
    widgetOptionRules(config, [...this.standard, ...flatOptions(this.options)], this.dialog.adding ? undefined : this.opened);
    sectionRules(config, this.options);
    for (const key of this.pathKeys) {
      const path = config.paths[key] as SchemaPathTree<IWidgetPath>;
      hiddenUnlessShown(config, path as SchemaPath<unknown>, this.unitOptionsOf(key));
      pathRules(path as SchemaPathTree<PathSettings>, valueOf => valueOf(path as SchemaPath<IWidgetPath>), this.pathChoice, this.data,
        () => this.openedPaths.get(key));
    }
    for (const list of listOptions(this.options)) {
      listRules(valueAt<SchemaPath<ListItem[]>>(config, list.key), list, this.pathChoice, this.data, valueAt<ListItem[] | undefined>(this.opened, list.key));
    }
  });

  /**
   * The Display tab: Appearance (the standard options, then those the widget declares in it), then the widget's options;
   * Units comes last (`unitPaths`).
   */
  protected readonly blocks = this.blocksOf([
    { kind: 'group', section: 'appearance', options: this.standardRows() },
    ...this.options.filter(item => item.kind !== 'list' && item.kind !== 'tab')
  ]);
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
    return {
      key, field, settings,
      invalid: computed(() => settings.some(setting => setting().invalid())),
      /** The field of its display unit; none for a path without a unit, such as a boolean. */
      unit: field.convertUnitTo as FieldTree<unknown> | undefined,
      // What the widget says of its path does not change while the form is open.
      hasUnit: hasUnitChoice(field().value()) && !this.unitOptionsOf(key).length
    };
  });
  /**
   * The paths that the widget can do without, and that have no data now: the boat may not have them. They are not asked
   * for, and keep their value: what they show appears with its data. One that the user changes is no longer one of them.
   */
  private readonly missingPaths = computed(() => this.pathFields.filter(({ key, field }) => {
    const { path, pathRequired } = field().value();
    return pathRequired === false && !field().hidden() && isWaiting(this.data, path, this.openedPaths.get(key));
  }));
  protected readonly missingNames = computed(() => this.missingPaths().map(({ field }) => field().value().description).join(', '));
  /** The paths of the widget's code that have no data, with what the widget says to do. */
  protected readonly missingCodePaths = Object.values<PathDescription>(this.dialog.widget.PATHS ?? {}).flatMap(({ path, noDataHint }) =>
    path && noDataHint && !this.data.hasValueNow(path) ? [{ path: path.replace(/^self\./, ''), hint: noDataHint }] : []);
  /** The user asked to see the missing paths, to choose others. */
  protected readonly showMissing = signal(false);
  /** The paths that have their card in Data. */
  protected readonly shownPaths = computed(() => this.pathFields.filter(path =>
    !path.field().hidden() && (this.showMissing() || !this.missingPaths().includes(path))));
  /** The paths whose display unit the user chooses now: those with a unit to choose, once chosen and while shown. */
  protected readonly unitPaths = computed(() => this.shownPaths().filter(({ field, hasUnit }) => hasUnit && !!field.path().value()));
  /** The name of each row of Units, told apart from the others. */
  protected readonly unitNames = computed(() => pathNames(this.unitPaths().map(({ field }) => field.path().value() ?? '')));
  protected readonly unitsInvalid = computed(() => this.unitPaths().some(({ unit }) => !!unit?.().invalid()));
  protected readonly displayInvalid = computed(() => this.blocks.some(block => block.invalid()) || this.unitsInvalid());
  protected readonly ownPathsField = 'filterSelfPaths' in this.dialog.widget.DEFAULT_CONFIG ? this.form.filterSelfPaths as FieldTree<boolean> : undefined;
  protected readonly pathsInvalid = computed(() => this.pathFields.some(({ invalid }) => invalid()));
  /** The fields of each tab, in the order of the tabs: Display, the lists, the widget's tabs, Data, hidden ones included. */
  private readonly tabFields: { shown: () => boolean; fields: FieldTree<unknown>[] }[] = [
    { shown: () => true, fields: [...this.blocks.flatMap(({ rows }) => fieldsOf(rows)), ...this.pathFields.flatMap(({ unit, hasUnit }) => unit && hasUnit ? [unit] : [])] },
    ...this.lists.map(({ field }) => ({ shown: () => true, fields: [field as FieldTree<unknown>] })),
    ...this.tabs.map(({ blocks, shown }) => ({ shown, fields: blocks.flatMap(({ rows }) => fieldsOf(rows)) })),
    ...(this.pathFields.length ? [{ shown: () => true, fields: this.pathFields.flatMap(({ settings }) => settings) }] : [])
  ];
  /** The tab shown: set when the form opens (`firstTab()`); Save with an error opens the tab of the first one. */
  protected readonly selectedTab = signal(0);
  private readonly injector = inject(Injector);
  constructor() {
    for (const { field } of this.pathFields) {
      field().value.update(path => openPath(path, path, this.data, this.units));
    }
    this.scaleUnit = this.config().paths?.[this.pathKeys[0]]?.convertUnitTo ?? '';
    for (const { option, field } of listOptions(this.options).map(list => this.listOf(list))) {
      field().value.update(items => openItems(items, option, this.data, this.units));
    }
    this.selectedTab.set(this.firstTab());
  }

  /** The config to edit: the saved one, or for a widget being added, its default one with the best paths of the boat. */
  private openedConfig(): DialogConfig {
    const { widget, config, adding } = this.dialog;
    const resolved = resolvedConfig(widget, config);
    return (adding ? withSuggestedPaths(widget, resolved, path => this.data.hasValueNow(path)) : resolved) as DialogConfig;
  }

  /**
   * Whether a path can stay without data as the form opened it: not one that the user has just put to use, nor one that a
   * widget being added needs.
   */
  private canWait(pathKey: string): boolean {
    const options = this.unitOptionsOf(pathKey);
    const wasUsed = !options.length || options.some(({ shownWhen }) => shownWhen?.(this.opened) ?? true);
    return wasUsed && (!this.dialog.adding || this.opened.paths[pathKey].pathRequired === false);
  }

  /** The options that set the display unit of a path, for a widget that does not leave it in Units. */
  private unitOptionsOf(pathKey: string): WidgetOption[] {
    return flatOptions(this.options).filter(({ key }) => key === `paths.${pathKey}.convertUnitTo`);
  }

  /** The standard options in Appearance: Ignore Zones takes a whole row above those the widget adds, which depend on it. */
  private standardRows(): WidgetOption[] {
    const adds = this.options.some(option => option.kind === 'group' && option.section === 'appearance');
    return this.standard.map(option => adds && option.key === 'ignoreZones' ? { ...option, wide: true } as WidgetOption : option);
  }

  /**
   * The blocks of a tab: each group is a section, the shared ones first and each once (its groups' options together, in
   * their order); an empty one is not shown. The options between groups make a block without a title.
   */
  private blocksOf(items: readonly TabItem[]): DisplayBlock[] {
    const blocks: DisplayBlock[] = [];
    let loose: DisplayRow[] = [];
    const endLoose = (): void => {
      if (loose.length) blocks.push(blockOf(loose));
      loose = [];
    };
    for (const item of sharedOnce(inSectionOrder(items))) {
      if (item.kind === 'tab') continue;
      if (item.kind === 'group') {
        endLoose();
        // KIP's Appearance without a standard option to show; a section of a widget always shows, its checkbox at least.
        if (item.options.length || item.key) blocks.push(this.sectionOf(item));
      } else {
        loose.push(this.rowOf(item));
      }
    }
    endLoose();
    return blocks;
  }

  private sectionOf(group: SectionSpec): DisplayBlock {
    const { enabledWhen, shownWhen } = group;
    return {
      ...blockOf(group.options.map(option => this.rowOf(option))),
      section: {
        group,
        title: sectionTitle(group),
        checkbox: group.key ? valueAt<FieldTree<boolean>>(this.form, group.key) : undefined,
        shown: computed(() => shownWhen?.(this.config()) ?? true),
        disabled: computed(() => !(enabledWhen?.(this.config()) ?? true))
      }
    };
  }

  private rowOf(item: ListOption | WidgetOption): DisplayRow {
    if (item.kind === 'list') {
      const list = this.listOf(item);
      return { kind: 'list', ...list, shown: computed(() => !list.field().hidden()) };
    }
    const field = fieldOf(this.form, item);
    // Its field may be shown by the same option in another section.
    return { kind: 'option', option: item, field, shown: computed(() => !field().hidden() && (item.shownWhen?.(this.config()) ?? true)) };
  }

  /** A list, with the item open in it: kept while its tab is not shown, and opened on its first error by Save. */
  private listOf(option: ListOption): ListBlock {
    let list = this.listBlocks.get(option);
    if (!list) {
      list = { option, field: fieldOf(this.form, option) as FieldTree<ListItem[]>, open: signal<string | null>(null) };
      this.listBlocks.set(option, list);
    }
    return list;
  }

  /** The part of a path that `path-option` edits: the rest of it is the widget's. */
  protected settingsOf(path: FieldTree<IWidgetPath>): FieldTree<PathSettings> {
    return path as unknown as FieldTree<PathSettings>;
  }

  /**
   * The title and the scale of the widget follow the metadata of the path just chosen. Not in a widget of several paths:
   * its title is not the name of one of them.
   */
  protected useMetadataOf(path: PathSettings): void {
    if (this.pathKeys.length > 1) return;
    this.scaleUnit = path.convertUnitTo ?? '';
    const meta = this.data.getPathMeta(path.path ?? '');
    if (!meta) return;
    this.config.update(config => {
      const next = { ...config };
      if (meta.displayName && config.title !== undefined) next.title = meta.displayName;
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

  /** The scale follows the unit the user has just chosen: 0 to 20 knots becomes 0 to 37.04 km/h. */
  protected convertScale(unit: string): void {
    const scale = this.config().displayScale;
    if (!scale || this.pathKeys.length > 1) return;
    // No unit yet, or one that writes a text (a duration): the ends are in none, and keep their numbers.
    const from = this.units.convertBetween(this.scaleUnit, this.scaleUnit, 0) === null ? unit : this.scaleUnit;
    if (from !== unit) {
      // The widget draws its default for an end left empty: that one is converted too.
      const defaults = this.dialog.widget.DEFAULT_CONFIG.displayScale;
      const lower = this.units.convertBetween(from, unit, scale.lower ?? defaults?.lower ?? 0);
      const upper = this.units.convertBetween(from, unit, scale.upper ?? defaults?.upper ?? 0);
      // To a unit that writes a text: the scale waits, in its own unit, for the next choice.
      if (lower === null || upper === null) return;
      this.config.update(config => ({ ...config, displayScale: { ...scale, ...tidyEnds(lower, upper) } }));
    }
    this.scaleUnit = unit;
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

  /** The tab to open on: Data when the widget is being added, else the first tab with an error, else Display. */
  private firstTab(): number {
    const shownTabs = this.tabFields.filter(tab => tab.shown());
    if (this.dialog.adding && this.pathFields.length) return shownTabs.length - 1;
    return Math.max(0, shownTabs.findIndex(({ fields }) => fields.some(field => field().invalid())));
  }

  private showFirstError(): void {
    const shownTabs = this.tabFields.filter(tab => tab.shown()).map(({ fields }) => fields);
    const tab = shownTabs.findIndex(fields => fields.some(field => field().invalid()));
    const field = shownTabs[tab]?.find(candidate => candidate().invalid());
    // The field with the error: the item or the setting of a path, inside a list or a card; or any field in error, should
    // one be in no tab.
    const leaf = field ? field().errorSummary()[0]?.fieldTree ?? field : this.form().errorSummary()[0]?.fieldTree;
    if (tab >= 0) this.selectedTab.set(tab);
    // In the list of the error, its item opens, so that its field is there to take the focus.
    const list = [...this.listBlocks.values()].find(({ field: items }) => (items as FieldTree<unknown>) === field);
    if (list) {
      const items = list.field;
      const item = items().value().find((_item, at) => items[at]().invalid());
      if (item) list.open.set(item.id);
    }
    if (leaf) afterNextRender(() => leaf().focusBoundControl(), { injector: this.injector });
  }
}

/**
 * The items of a tab, each shared section once: the groups that name it make one, with their options in their order, and
 * what each says of the section (hint, checkbox, conditions), the first one's first.
 */
function sharedOnce(items: readonly TabItem[]): TabItem[] {
  return items.reduce<TabItem[]>((merged, item) => {
    const last = merged.at(-1);
    if (item.kind === 'group' && item.section && last?.kind === 'group' && last.section === item.section) {
      merged[merged.length - 1] = { ...defaults({ ...last }, item), options: [...last.options, ...item.options] } as TabItem;
    } else {
      merged.push(item);
    }
    return merged;
  }, []);
}

/** The ends of a scale without the noise of their calculation: six digits of the larger one. */
function tidyEnds(lower: number, upper: number): { lower: number; upper: number } {
  const size = Math.max(Math.abs(lower), Math.abs(upper));
  const decimals = size ? Math.min(20, Math.max(0, 5 - Math.floor(Math.log10(size)))) : 0;
  return { lower: Number(lower.toFixed(decimals)), upper: Number(upper.toFixed(decimals)) };
}

function blockOf(rows: DisplayRow[]): DisplayBlock {
  return {
    rows, invalid: computed(() => rows.some(row => row.shown() && row.field().invalid())),
    ownPaths: computed(() => rows.some(row => row.kind === 'option' && choosesPath(row.option) && row.shown()))
  };
}

function fieldsOf(rows: readonly DisplayRow[]): FieldTree<unknown>[] {
  return rows.map(row => row.field as FieldTree<unknown>);
}
