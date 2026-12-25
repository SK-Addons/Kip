import { InjectionToken, type Type } from '@angular/core';
import { disabled, type FieldTree, hidden, type SchemaPath, type SchemaPathTree } from '@angular/forms/signals';
import type { WidgetConfig } from '../../core/widget/widget-config';
import { flatOptions, type OwnControl, type OwnOption, valueAt, type WidgetOption, type WidgetOptions } from '../../core/widget/widget-options';
import { ColorOptionComponent } from './color-option/color-option.component';
import { colorRules } from './color-option/color-rules';
import { DevicesOptionComponent } from './devices-option/devices-option.component';
import { NumberOptionComponent } from './number-option/number-option.component';
import { numberRules } from './number-option/number-rules';
import { SelectOptionComponent } from './select-option/select-option.component';
import { TextOptionComponent } from './text-option/text-option.component';
import { textRules } from './text-option/text-rules';
import { ToggleOptionComponent } from './toggle-option/toggle-option.component';
import { UnitOptionComponent } from './unit-option/unit-option.component';
import { unitRules } from './unit-option/unit-rules';

interface OptionKind<O extends WidgetOption> {
  /** Its inputs: the `option` as the widget declares it, and the `field` of the form that it sets. */
  control: Type<unknown>;
  /** What the form checks for an option of this kind. */
  rules?(field: SchemaPath<never>, option: O, config: SchemaPath<never>): void;
  /** Its control always takes the whole row of the dialog. The others take one column, unless the option is `wide`. */
  fullRow?: true;
}

/**
 * The control and the rules of each kind of option, but those that a widget brings (`own`). A new kind is a folder here, its type in
 * `core/widget/widget-options.ts` and its line in this list.
 */
export const OPTION_KINDS: { [K in Exclude<WidgetOption, OwnOption>['kind']]: OptionKind<Extract<WidgetOption, { kind: K }>> } = {
  text: { control: TextOptionComponent, rules: textRules },
  number: { control: NumberOptionComponent, rules: numberRules },
  toggle: { control: ToggleOptionComponent },
  select: { control: SelectOptionComponent },
  color: { control: ColorOptionComponent, rules: colorRules, fullRow: true },
  unit: { control: UnitOptionComponent, rules: unitRules },
  devices: { control: DevicesOptionComponent, fullRow: true }
};

/** The options dialog as a widget's own control sees it. */
export interface OptionsForm {
  /** The form on the widget's whole config. */
  readonly form: FieldTree<WidgetConfig>;
}
/** For a widget's own control that needs more of the config than the field of its option. */
export const OPTIONS_FORM = new InjectionToken<OptionsForm>('OPTIONS_FORM');

const ownControls = new WeakMap<OwnOption, OwnControl>();

/**
 * Loads the controls that a widget brings. To call before its options dialog opens.
 *
 * @param options The widget's options.
 * @returns Settles once they are loaded, or fails with the first one that cannot be.
 * @example await loadOwnControls(OPTIONS)
 */
export async function loadOwnControls(options: WidgetOptions): Promise<void> {
  await Promise.all(flatOptions(options).map(async option => {
    if (option.kind === 'own' && !ownControls.has(option)) ownControls.set(option, await option.load());
  }));
}

/** The control that shows an option. */
export function controlOf(option: WidgetOption): Type<unknown> {
  return option.kind === 'own' ? ownControlOf(option).control : OPTION_KINDS[option.kind].control;
}

/**
 * Whether an option takes the whole row of the dialog: by its kind, a widget's own control included, or because it is `wide`.
 *
 * @param option The option.
 * @returns `true` for the whole row, `false` for one column.
 * @example takesFullRow({ kind: 'color', key: 'bgColor', label: 'Background Color' }) // true
 */
export function takesFullRow(option: WidgetOption): boolean {
  if (option.kind === 'own') return true;
  return !!OPTION_KINDS[option.kind].fullRow || ('wide' in option && !!option.wide);
}

function ownControlOf(option: OwnOption): OwnControl {
  const own = ownControls.get(option);
  if (!own) throw new Error(`The control of the option '${option.key}' is not loaded: see loadOwnControls().`);
  return own;
}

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
    if (option.kind === 'own') {
      ownControlOf(option).rules?.(field as never, config as never);
    } else {
      (OPTION_KINDS[option.kind] as OptionKind<WidgetOption>).rules?.(field as SchemaPath<never>, option, config as SchemaPath<never>);
    }
  }
}
