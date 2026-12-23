import type { Type } from '@angular/core';
import { disabled, type FieldTree, type SchemaPath, type SchemaPathTree } from '@angular/forms/signals';
import type { WidgetOption } from '../../core/widget/widget-options';
import { ColorOptionComponent } from './color-option/color-option.component';
import { colorRules } from './color-option/color-rules';
import { NumberOptionComponent } from './number-option/number-option.component';
import { numberRules } from './number-option/number-rules';
import { SelectOptionComponent } from './select-option/select-option.component';
import { TextOptionComponent } from './text-option/text-option.component';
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
  text: { control: TextOptionComponent },
  number: { control: NumberOptionComponent, rules: numberRules },
  toggle: { control: ToggleOptionComponent },
  select: { control: SelectOptionComponent },
  color: { control: ColorOptionComponent, rules: colorRules }
};

/** The part of a form or of its schema that a key such as `gauge.showPitch` names. */
function at(root: unknown, key: string): unknown {
  return key.split('.').reduce((part, name) => (part as Record<string, unknown>)[name], root);
}

/**
 * The field of the form that an option sets.
 *
 * @param form The form on the widget's config.
 * @param option The option.
 * @returns Its field.
 * @example fieldOf(this.form, { kind: 'toggle', key: 'gauge.showPitch', label: 'Show Pitch' })
 */
export function fieldOf(form: object, option: WidgetOption): FieldTree<unknown> {
  return at(form, option.key) as FieldTree<unknown>;
}

/**
 * The rules of the form that come from the options: those of each kind, and what can be changed now. To call in the
 * form's schema.
 *
 * @param config The root of the schema: the widget's config.
 * @param options The widget's options, groups opened (`flatOptions`).
 * @example form(this.config, config => widgetOptionRules(config, flatOptions(OPTIONS)))
 */
export function widgetOptionRules<C extends object>(config: SchemaPathTree<C>, options: readonly WidgetOption[]): void {
  for (const option of options) {
    const field = at(config, option.key) as SchemaPath<unknown>;
    if (option.enabledWhen) {
      disabled(field, { when: ({ valueOf }) => !option.enabledWhen!(valueOf(config as SchemaPath<C>)) });
    }
    (OPTION_KINDS[option.kind] as OptionKind<WidgetOption>).rules?.(field as SchemaPath<never>, option);
  }
}
