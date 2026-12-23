import { required, type SchemaPath } from '@angular/forms/signals';
import type { UnitOption } from '../../../core/widget/widget-options';

/** The rules of a unit: the user must choose one. */
export function unitRules(field: SchemaPath<string>, { label }: UnitOption): void {
  required(field, { message: `${label} is required.` });
}
