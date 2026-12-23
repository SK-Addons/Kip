import type { Type } from '@angular/core';
import { disabled, type FieldTree, hidden, type SchemaPath, type SchemaPathTree } from '@angular/forms/signals';
import { valueAt, type WidgetOption } from '../../core/widget/widget-options';
import { ColorOptionComponent } from './color-option/color-option.component';
import { colorRules } from './color-option/color-rules';
import { NumberOptionComponent } from './number-option/number-option.component';
import { numberRules } from './number-option/number-rules';
import { SelectOptionComponent } from './select-option/select-option.component';
import { TextOptionComponent } from './text-option/text-option.component';
import { textRules } from './text-option/text-rules';
import { ToggleOptionComponent } from './toggle-option/toggle-option.component';

interface OptionKind<O extends WidgetOption> {
  /** Its inputs: the `option` as the widget declares it, and the `field` of the form that it sets. */
  control: Type<unknown>;
  /** What the form checks for an option of this kind. */
  rules?(field: SchemaPath<never>, option: O): void;
}

/**
 * The control and the rules of each kind of option. A new kind is a folder here, its type in
 * `core/widget/widget-options.ts` and its line in this list.
 */
export const OPTION_KINDS: { [K in WidgetOption['kind']]: OptionKind<Extract<WidgetOption, { kind: K }>> } = {
  text: { control: TextOptionComponent, rules: textRules },
  number: { control: NumberOptionComponent, rules: numberRules },
  toggle: { control: ToggleOptionComponent },
  select: { control: SelectOptionComponent },
  color: { control: ColorOptionComponent, rules: colorRules }
};

/**
 * The field of the form that an option sets.
 *
 * @param form The form on the widget's config, or the part of it on an item of a list.
 * @param option The option.
 * @returns Its field.
 * @example fieldOf(this.form, { kind: 'toggle', key: 'gauge.showPitch', label: 'Show Pitch' })
 */
export function fieldOf(form: object, option: { key: string }): FieldTree<unknown> {
  return valueAt(form, option.key);
}

/**
 * The rules of the form that come from the options: those of each kind, and what is shown and can be changed now. To call in the
 * form's schema.
 *
 * @param config The widget's config in the schema, or an item of a list.
 * @param options The widget's options, groups opened (`flatOptions`).
 * @example form(this.config, config => widgetOptionRules(config, flatOptions(OPTIONS)))
 */
export function widgetOptionRules<C extends object>(config: SchemaPathTree<C>, options: readonly WidgetOption[]): void {
  for (const option of options) {
    const field = valueAt<SchemaPath<unknown>>(config, option.key);
    if (option.enabledWhen) {
      disabled(field, { when: ({ valueOf }) => !option.enabledWhen!(valueOf(config as SchemaPath<C>)) });
    }
    if (option.shownWhen) {
      hidden(field, { when: ({ valueOf }) => !option.shownWhen!(valueOf(config as SchemaPath<C>)) });
    }
    (OPTION_KINDS[option.kind] as OptionKind<WidgetOption>).rules?.(field as SchemaPath<never>, option);
  }
}
