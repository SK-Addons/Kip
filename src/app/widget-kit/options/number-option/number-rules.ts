import { max, min, required, type SchemaPath } from '@angular/forms/signals';
import type { NumberOption } from '../../../core/widget/widget-options';

/** The rules of a number: its limits, and a value when it needs one. */
export function numberRules(field: SchemaPath<number | null>, option: NumberOption): void {
  const message = messageOf(option);
  if (option.required) required(field, { message });
  if (option.min !== undefined) min(field, option.min, { message });
  if (option.max !== undefined) max(field, option.max, { message });
}

function messageOf({ label, min: from, max: to }: NumberOption): string {
  if (from !== undefined && to !== undefined) return `Enter a number from ${from} to ${to}.`;
  if (from !== undefined) return `Enter a number of at least ${from}.`;
  if (to !== undefined) return `Enter a number of at most ${to}.`;
  return `${label} is required.`;
}
