import { required, validate, type LogicFn, type PathKind, type SchemaPath, type SchemaPathRules } from '@angular/forms/signals';

const NAME_REQUIRED = 'This field is required.';

/**
 * The rules of a Name of this device field (D20): required, and a name of spaces only counts as none.
 *
 * @param path The name's field.
 * @param when When the name is required; always when left out.
 * @example form(model, path => deviceNameRules(path.deviceName));
 */
export function deviceNameRules<TPathKind extends PathKind = PathKind.Root>(
  path: SchemaPath<string, SchemaPathRules.Supported, TPathKind>,
  when?: LogicFn<string, boolean, TPathKind>
): void {
  required(path, { message: NAME_REQUIRED, when });
  validate(path, context => {
    const value = context.value();
    return value && !value.trim() && (!when || when(context)) ? { kind: 'blank', message: NAME_REQUIRED } : undefined;
  });
}
