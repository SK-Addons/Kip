import { required, type SchemaPath } from '@angular/forms/signals';
import type { ColorOption } from '../../../core/widget/widget-options';

/** A colour is always needed. */
export function colorRules(field: SchemaPath<string>, option: ColorOption): void {
  required(field, { message: `${option.label} is required.` });
}
