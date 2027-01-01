import type { Type } from '@angular/core';
import type { IWidgetPath } from '../interfaces/widgets-interface';
import type { WidgetConfig, WidgetPath } from './widget-config';

/**
 * The keys of a widget's config that hold a value of type `V`, up to three names long: `color`, `gauge.showPitch`. Any key when
 * the config type is not known, or only the `id` of an item.
 */
export type OptionKey<C extends object, V> = [Exclude<keyof C, 'id'>] extends [never] ? string : KeyOfType<C, V, [1, 1]>;
/** `Deeper` has one element per level that can still be opened. */
type KeyOfType<T, V, Deeper extends unknown[]> = {
  [K in keyof T & string]-?:
    NonNullable<T[K]> extends V ? K
    : NonNullable<T[K]> extends readonly unknown[] ? never
    : NonNullable<T[K]> extends object ? Deeper extends [unknown, ...infer Rest] ? `${K}.${KeyOfType<NonNullable<T[K]>, V, Rest>}` : never
    : never
}[keyof T & string];

interface OptionBase<C extends object, V> {
  /** The config key the option sets. It must have a value in the widget's `DEFAULT_CONFIG`. */
  key: OptionKey<C, V>;
  label: string;
  /** The option can be changed only while this holds for the config being edited. Its value is kept meanwhile. */
  enabledWhen?(config: C): boolean;
  /**
   * The option has a meaning only while this holds, such as the settings of one type of gauge. It is not shown nor checked
   * otherwise, and its value is kept.
   */
  shownWhen?(config: C): boolean;
}

/** What the options with a field have. */
interface FieldOption<C extends object, V> extends OptionBase<C, V> {
  /** A short explanation under the field. */
  hint?: string;
}

/** An option that takes one column of the dialog, unless it asks for the whole row. The other kinds always take the whole row. */
interface ColumnOption {
  /** The option takes a whole row of the dialog. */
  wide?: boolean;
}

/** A line of text. */
export interface TextOption<C extends object = object> extends FieldOption<C, string>, ColumnOption {
  kind: 'text';
  required?: boolean;
  /** What the text is, for the keyboard of a touch screen. A line of text by default. */
  inputType?: 'url';
}

/** A number, within limits when it has some. */
export interface NumberOption<C extends object = object> extends FieldOption<C, number>, ColumnOption {
  kind: 'number';
  min?: number;
  max?: number;
  /** The limit when it depends on another option, instead of `max`. */
  maxFor?(config: C): number;
  required?: boolean;
}

/** On or off. */
export interface ToggleOption<C extends object = object> extends OptionBase<C, boolean>, ColumnOption {
  kind: 'toggle';
  /** What to know before turning it on, under the label. */
  remark?: string;
}

/** One value of a list. A boolean, when its two values say more with a name each than as on and off. */
export interface SelectOption<C extends object = object> extends FieldOption<C, string | boolean>, ColumnOption {
  kind: 'select';
  choices: readonly { value: string | boolean; label: string }[];
}

/** One of the theme's colours. */
export interface ColorOption<C extends object = object> extends FieldOption<C, string> {
  kind: 'color';
}

/**
 * The display unit of the widget's values. Or the one of a path (`paths.depthPath.convertUnitTo`), for a widget that shows it
 * beside what the path is used for: the path then leaves Units, and its card is in Data only while one of its units is shown.
 */
export interface UnitOption<C extends object = object> extends FieldOption<C, string>, ColumnOption {
  kind: 'unit';
  /** Only the units of this group, such as `Length`. */
  group?: string;
}

/** Devices found under a Signal K root, by their ids. */
export interface DevicesOption<C extends object = object> extends FieldOption<C, readonly (string | { id: string })[]> {
  kind: 'devices';
  /** The path of the family, such as `electrical.batteries`. */
  root: string;
  /** How many parts of the path make the id: two for a tank, `fuel.0`. One by default. */
  idParts?: number;
  /** The config holds the ids themselves, instead of an object with the `id` of each device. */
  asIds?: boolean;
  /** What a device is called, in the line under the choices: `{ one: 'battery', many: 'batteries' }`. */
  noun: { one: string; many: string };
  /**
   * The devices are the members of this, such as `bank`: none chosen is none. Without it, none chosen is every device
   * found, new ones too.
   */
  membersOf?: string;
}

/** What a widget gives for an option with a control of its own. */
export interface OwnControl {
  /** Its component. Its input `field` is the field of the form at the option's key. */
  control: Type<unknown>;
  /**
   * What the form checks at the option's key, and of the config when the control sets more. Called in the form's schema, in an
   * injection context. The widget gives `field` the type of its value, such as
   * `SchemaPath<string>`, and `config` its own: `SchemaPathTree<EngineConfig>`. `saved` is the config that the form opened;
   * none while the widget is being added.
   */
  rules?(field: never, config: never, saved?: WidgetConfig): void;
  /** Its control chooses a path: its tab ends with Restrict to own vessel, as Data does. */
  choosesPath?: true;
}

/**
 * An option that no other kind can set. The control is a component in the widget's folder, loaded when the dialog opens.
 * What it needs of the rest of the config is in `OPTIONS_FORM` (`widget-kit/options/`).
 */
export interface OwnOption<C extends object = object> extends Omit<OptionBase<C, unknown>, 'key' | 'label'> {
  kind: 'own';
  /** The config key the option sets, of any type. */
  key: string;
  load(): Promise<OwnControl>;
}

/** What the user sets on a path. */
export type PathSettings = Pick<IWidgetPath, 'path' | 'source' | 'sampleTime' | 'convertUnitTo'>;
/** What the widget says of a path: which ones suit it, and what can be set. */
export type PathSpec = Pick<IWidgetPath,
  'pathType' | 'supportsPut' | 'zonesOnlyPaths' | 'pathRequired' | 'pathSkUnitsFilter' | 'showPathSkUnitsFilter' | 'showConvertUnitTo' | 'numericUnitsOnly'>;

/** The path of a new item, before the user chooses one. */
export const NEW_PATH: PathSettings = { path: null, source: 'default', sampleTime: 500 };

/** An option of a widget: one kind per control of `widget-kit/options/`. */
export type WidgetOption<C extends object = object> =
  TextOption<C> | NumberOption<C> | ToggleOption<C> | SelectOption<C> | ColorOption<C>
  | UnitOption<C> | DevicesOption<C> | OwnOption<C>;

/**
 * The keys of the options that KIP gives a widget: Title, Show Title, Color, Ignore Zones configuration and Restrict to own vessel. A widget
 * that has one of them in its `DEFAULT_CONFIG` gets its option, with its control and place set by KIP; its `OPTIONS` cannot name it.
 */
export const STANDARD_KEYS = ['title', 'showTitle', 'color', 'ignoreZones', 'filterSelfPaths'] as const;
export type StandardKey = typeof STANDARD_KEYS[number];

/** An option of the widget's config, one of the standard ones excepted. The options of an item may still set its `color`. */
type ConfigOption<C extends object> = WithoutStandardKey<WidgetOption<C>>;
type WithoutStandardKey<O> = O extends { key: infer K } ? Omit<O, 'key'> & { key: Exclude<K, StandardKey> } : never;

/**
 * The sections that several widgets have, by the name a widget gives in `section`, with their titles, in the order KIP
 * shows them: before the widget's own sections and Units. Appearance holds KIP's standard options; a widget's options
 * declared in it come after them.
 */
export const SHARED_SECTIONS = { appearance: 'Appearance', readout: 'Readout', scale: 'Scale', layout: 'Layout' } as const;
export type SharedSection = keyof typeof SHARED_SECTIONS;

/**
 * Options that belong together: a section, under a title. What it says of itself holds for every option in it. A section
 * that several widgets have (`section`) gets its title and its place from KIP; the widget's own come after it, in the
 * order declared.
 *
 * @example
 * { kind: 'group', section: 'readout', options: [DECIMAL_PLACES] }
 * { kind: 'group', key: 'showMiniChart', label: 'Background Graph', hint: 'A chart of the last minutes behind the value.', options: [
 *   { kind: 'toggle', key: 'miniChartShowScale', label: 'Show Scale' }
 * ] }
 */
export type OptionGroup<C extends object = object> = GroupFields<C> & (
  | { /** The title of the widget's own section. */ label: string; section?: undefined }
  | { /** One of the sections that several widgets have (`SHARED_SECTIONS`). */ section: SharedSection; label?: undefined }
);

interface GroupFields<C extends object> {
  kind: 'group';
  /**
   * A boolean of the config that the section's title sets, as a checkbox: off, the options of the section are hidden, and
   * their values kept.
   */
  key?: Exclude<OptionKey<C, boolean>, StandardKey>;
  /** A short explanation at the top of the section, shown even while its checkbox is off. */
  hint?: string;
  /** Without its outline: its title on the tab, its content set 16px in, as Material 3 sets a list under its header. For a tab of cards. */
  flat?: boolean;
  /** Half the width of the tab, beside the next section like it, its options one under the other. The whole width on a phone. */
  half?: boolean;
  /** The section, its checkbox included, can be changed only while this holds. Its values are kept meanwhile. */
  enabledWhen?(config: C): boolean;
  /** Why the section cannot be changed, shown in it while `enabledWhen` does not hold. */
  disabledHint?: string;
  /** The section has a meaning only while this holds. It is not shown nor checked otherwise, and its values are kept. */
  shownWhen?(config: C): boolean;
  options: readonly (ConfigOption<C> | ListOption<C>)[];
}

/**
 * The title of a section: its own, or KIP's for a shared one.
 *
 * @param group The section.
 * @returns Its title.
 * @example sectionTitle({ kind: 'group', section: 'readout', options: [] }) // 'Readout'
 */
export function sectionTitle(group: { label?: string; section?: SharedSection }): string {
  return group.section ? SHARED_SECTIONS[group.section] : group.label ?? '';
}

/**
 * Items of a tab in the order KIP shows them: the shared sections first, in their order (`SHARED_SECTIONS`), then the rest
 * as declared.
 *
 * @param items The items of a tab, as the widget declares them.
 * @returns The same items, in that order.
 * @example inSectionOrder([{ kind: 'group', section: 'scale', options }, { kind: 'group', section: 'readout', options }]) // readout, scale
 */
export function inSectionOrder<T extends { kind: string; section?: SharedSection }>(items: readonly T[]): T[] {
  const order = Object.keys(SHARED_SECTIONS);
  const rank = (item: T): number => item.section ? order.indexOf(item.section) : order.length;
  return [...items].sort((a, b) => rank(a) - rank(b));
}

/** An item of a list: KIP gives each one its id, which also names its path for `WidgetDataDirective.observe()`. */
export interface ListItem {
  id: string;
}

/** The path of an item, with its settings, all in the item. */
export interface ItemPathOption<I extends ListItem = ListItem> {
  kind: 'path';
  key: OptionKey<I, PathSettings>;
  /** What suits the item as it is now: it can depend on the item's other options. */
  spec(item: I): PathSpec;
}

/**
 * Items that the user adds, orders and deletes, such as the controls of a panel. Each item is one object of the config,
 * with its options and at most one path. The list has its own tab, unless it is declared in one.
 */
export interface ListOption<C extends object = object, I extends ListItem = ListItem> {
  kind: 'list';
  /** The config key of the list. */
  key: OptionKey<C, readonly I[]>;
  /** The name of the tab. */
  label: string;
  /** What an item is called, for the names of the buttons: "Add control". */
  itemLabel: string;
  options: readonly (WidgetOption<I> | ItemPathOption<I>)[];
  /** A new item, before the user sets it. */
  newItem: Omit<I, 'id'>;
  /** How an item shows in its row of the list, closed or open. */
  row(item: I): ListRow;
  /** Under "No controls yet", while the list is empty. "Add the first one to show it on the panel." by default. */
  emptyText?: string;
}

/**
 * The row of an item in its list: a Material Symbol for what it is, its name over a summary.
 *
 * @example { icon: 'toggle_on', title: 'Anchor Light', summary: 'electrical.switches.anchor.state', color: 'blue' }
 */
export interface ListRow {
  /** A Material Symbol, such as `toggle_on`. */
  icon: string;
  /** Its name; "New control" while empty. */
  title: string;
  /** What it is, on one line: its path, its members. */
  summary: string;
  /** A theme colour, such as `blue`, for its name. */
  color?: string;
}

/** Options with a tab of their own. */
export interface OptionTab<C extends object = object> {
  kind: 'tab';
  label: string;
  /** The tab has a meaning only while this holds. It is not shown nor checked otherwise, and its values are kept. */
  shownWhen?(config: C): boolean;
  options: readonly (ConfigOption<C> | OptionGroup<C> | ListOption<C>)[];
}

/**
 * What the user can set on a widget, in the order of the dialog. An option can be in several sections, the same but for its
 * `shownWhen`: each one shows it when its own holds. These sections and their tab then have no condition nor checkbox. The widget says what can be set; KIP builds the dialog
 * and decides how it looks. The paths are not listed: every path of its `PATHS` that the user sets has its place.
 * Nor are the standard options (`STANDARD_KEYS`): KIP gives them from the keys of `DEFAULT_CONFIG`.
 *
 * @template C The widget's config type: only its keys are accepted.
 * @example
 * export const OPTIONS: WidgetOptions<HorizonConfig> = [
 *   { kind: 'toggle', key: 'gauge.showPitch', label: 'Show Pitch' },
 *   { kind: 'toggle', key: 'gauge.invertPitch', label: 'Reverse Pitch Axis', enabledWhen: config => !!config.gauge?.showPitch }
 * ];
 */
export type WidgetOptions<C extends object = object> = readonly (ConfigOption<C> | OptionGroup<C> | OptionTab<C> | ListOption<C>)[];

/**
 * What the key of an option names, in a config, a form or its schema.
 *
 * @param root The config, form or schema.
 * @param key The key, such as `gauge.showPitch`.
 * @returns What is there. The caller knows its type.
 * @example valueAt<boolean>(config, 'gauge.showPitch')
 */
export function valueAt<T>(root: object, key: string): T {
  return key.split('.').reduce<unknown>((part, name) => (part as Record<string, unknown>)[name], root) as T;
}

/**
 * The options of a widget in one list, groups and tabs opened. Its lists of items are apart: `listOptions()`.
 *
 * @param options The widget's options.
 * @returns Its options, without the groups and tabs.
 * @example flatOptions(OPTIONS).map(option => option.key)
 */
export function flatOptions(options: WidgetOptions): WidgetOption[] {
  return opened(options).filter((item): item is WidgetOption => item.kind !== 'list');
}

/**
 * The config keys that a widget's options set: those of its options, its lists and the checkboxes of its sections.
 *
 * @param options The widget's options.
 * @returns The keys, in the order of the dialog.
 * @example optionKeys(OPTIONS).filter(key => get(DEFAULT_CONFIG, key) === undefined) // the keys without a default
 */
export function optionKeys(options: WidgetOptions): string[] {
  return options.flatMap(item => {
    switch (item.kind) {
      case 'tab': return optionKeys(item.options);
      case 'group': return [...(item.key ? [item.key] : []), ...optionKeys(item.options)];
      default: return [item.key];
    }
  });
}

/** The lists of items of a widget, in a tab or not. */
export function listOptions(options: WidgetOptions): ListOption[] {
  return opened(options).filter((item): item is ListOption => item.kind === 'list');
}

/** The options without the groups and tabs around them. */
function opened(options: WidgetOptions): (WidgetOption | ListOption)[] {
  return options.flatMap(item => item.kind === 'group' || item.kind === 'tab' ? opened(item.options) : [item]);
}

/**
 * A config whose `paths` also hold those of its lists, each under the id of its item, for what follows a widget's paths:
 * live data and history. Not to be saved.
 *
 * @param config The widget's config.
 * @param options The widget's options.
 * @returns The config; the same one when the widget has no list.
 * @example withListPaths(config, OPTIONS).paths // { [control.id]: { path: 'self.electrical.switches.bilge.state', … } }
 */
export function withListPaths(config: WidgetConfig, options: WidgetOptions = []): WidgetConfig {
  const lists = listOptions(options);
  if (!lists.length) return config;
  const paths: Record<string, WidgetPath> = { ...config.paths };
  for (const list of lists) {
    const pathOption = list.options.find(option => option.kind === 'path');
    if (!pathOption) continue;
    for (const item of valueAt<ListItem[] | undefined>(config, list.key) ?? []) {
      paths[item.id] = { description: null, isPathConfigurable: true, ...pathOption.spec(item), ...valueAt<PathSettings>(item, pathOption.key) };
    }
  }
  return { ...config, paths };
}
