import { required, type SchemaPath } from '@angular/forms/signals';
import type { TextOption } from '../../../core/widget/widget-options';

/** A text that is required is not empty. */
export function textRules(field: SchemaPath<string>, option: TextOption): void {
  if (option.required) required(field, { message: `${option.label} is required.` });
}
