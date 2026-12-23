import { max, min, required, type SchemaPath } from '@angular/forms/signals';
import type { NumberOption } from '../../../core/widget/widget-options';
import type { ValueOf } from '../path-option/path-rules';

/** The rules of a number: its limits, and a value when it needs one. */
export function numberRules(field: SchemaPath<number | null>, option: NumberOption, config: SchemaPath<object>): void {
  const highest = (valueOf: ValueOf): number | undefined => option.maxFor ? option.maxFor(valueOf(config)) : option.max;
  const message = ({ valueOf }: { valueOf: ValueOf }): string => messageOf(option, highest(valueOf));
  if (option.required) required(field, { message });
  if (option.min !== undefined) min(field, option.min, { message });
  max(field, ({ valueOf }) => highest(valueOf), { message });
}

function messageOf({ label, min: from }: NumberOption, to: number | undefined): string {
  if (from !== undefined && to !== undefined) return `Enter a number from ${from} to ${to}.`;
  if (from !== undefined) return `Enter a number of at least ${from}.`;
  if (to !== undefined) return `Enter a number of at most ${to}.`;
  return `${label} is required.`;
}
