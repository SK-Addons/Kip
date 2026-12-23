/**
 * The keys of a widget's config that hold a value of type `V`, one level deep: `color`, `gauge.showPitch`. Any key when
 * the config type is not known.
 */
export type OptionKey<C extends object, V> = [keyof C] extends [never] ? string : {
  [K in keyof C & string]-?:
    NonNullable<C[K]> extends V ? K
    : NonNullable<C[K]> extends readonly unknown[] ? never
    : NonNullable<C[K]> extends object ? `${K}.${KeyOfType<NonNullable<C[K]>, V>}`
    : never
}[keyof C & string];
type KeyOfType<T, V> = { [K in keyof T & string]-?: NonNullable<T[K]> extends V ? K : never }[keyof T & string];

interface OptionBase<C extends object, V> {
  /** The config key the option sets. It must have a value in the widget's `DEFAULT_CONFIG`. */
  key: OptionKey<C, V>;
  label: string;
  /** The option takes a whole row of the dialog. */
  wide?: boolean;
  /** The option can be changed only while this holds for the config being edited. Its value is kept meanwhile. */
  enabledWhen?(config: C): boolean;
}

/** A line of text. */
export interface TextOption<C extends object = object> extends OptionBase<C, string> {
  kind: 'text';
  placeholder?: string;
}

/** A number, within limits when it has some. */
export interface NumberOption<C extends object = object> extends OptionBase<C, number> {
  kind: 'number';
  placeholder?: string;
  min?: number;
  max?: number;
  required?: boolean;
}

/** On or off. */
export interface ToggleOption<C extends object = object> extends OptionBase<C, boolean> {
  kind: 'toggle';
  /** What to know before turning it on, after the label. */
  remark?: string;
}

/** One value of a list. */
export interface SelectOption<C extends object = object> extends OptionBase<C, string> {
  kind: 'select';
  choices: readonly { value: string; label: string }[];
}

/** One of the theme's colours. */
export interface ColorOption<C extends object = object> extends OptionBase<C, string> {
  kind: 'color';
}

/** An option of a widget: one kind per control of `widget-kit/options/`. */
export type WidgetOption<C extends object = object> =
  TextOption<C> | NumberOption<C> | ToggleOption<C> | SelectOption<C> | ColorOption<C>;

/** A short explanation between options. */
export interface OptionHint {
  kind: 'hint';
  text: string;
}

/** Options that belong together, under a heading. */
export interface OptionGroup<C extends object = object> {
  kind: 'group';
  label: string;
  options: readonly (WidgetOption<C> | OptionHint)[];
}

/**
 * What the user can set on a widget, in the order of the dialog. The widget says what can be set; KIP builds the dialog
 * and decides how it looks. The paths are not listed: every path of the config with `isPathConfigurable` has its place.
 *
 * @template C The widget's config type: only its keys are accepted.
 * @example
 * export const OPTIONS: WidgetOptions<IWidgetSvcConfig> = [
 *   { kind: 'text', key: 'displayName', label: 'Widget Label', wide: true },
 *   { kind: 'toggle', key: 'gauge.showPitch', label: 'Show Pitch' },
 *   { kind: 'toggle', key: 'gauge.invertPitch', label: 'Reverse Pitch Axis', enabledWhen: config => !!config.gauge?.showPitch }
 * ];
 */
export type WidgetOptions<C extends object = object> = readonly (WidgetOption<C> | OptionGroup<C>)[];

/**
 * The options of a widget in one list, groups opened.
 *
 * @param options The widget's options.
 * @returns Its options, without headings and hints.
 * @example flatOptions(OPTIONS).map(option => option.key)
 */
export function flatOptions(options: WidgetOptions): WidgetOption[] {
  return options
    .flatMap(item => item.kind === 'group' ? item.options : [item])
    .filter((item): item is WidgetOption => item.kind !== 'hint');
}
