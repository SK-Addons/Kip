import { Component, computed, input, signal } from '@angular/core';
import { FormField, type FieldTree, type SchemaPath, validate } from '@angular/forms/signals';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatIconButton } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import type { OwnControl } from '../../../core/widget/widget-options';
import { SYSTEM_TIME_ZONE } from '../system-time-zone';

/** An offset such as `GMT-3:30`, in minutes. */
function minutesOf(offset: string): number {
  const [, sign, hours, minutes] = /([+-])(\d+)(?::(\d+))?/.exec(offset) ?? [];
  return hours ? (sign === '-' ? -1 : 1) * (Number(hours) * 60 + Number(minutes ?? 0)) : 0;
}

/** The time zones of the browser, by their offset now. The one of the device is first. */
function timeZones(): { label: string; offset: string }[] {
  const now = new Date();
  const offsetOf = (timeZone: string) => new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'shortOffset' })
    .formatToParts(now).find(part => part.type === 'timeZoneName')?.value ?? '';
  return [{ label: SYSTEM_TIME_ZONE, offset: '' }, ...Intl.supportedValuesOf('timeZone').map(label => ({ label, offset: offsetOf(label) }))
    .sort((left, right) => minutesOf(left.offset) - minutesOf(right.offset))];
}

/** The time zone that the value is shown in, in the options of the widget. */
@Component({
  selector: 'time-zone-option',
  templateUrl: './time-zone-option.component.html',
  imports: [FormField, MatAutocompleteModule, MatFormFieldModule, MatIconButton, MatIconModule, MatInputModule]
})
export class TimeZoneOptionComponent {
  public readonly field = input.required<FieldTree<string>>();

  private readonly timeZones = timeZones();
  /** Whether the text narrows the list. Not at first: the saved zone would be the only one to choose. */
  protected readonly narrowed = signal(false);
  protected readonly matching = computed(() => {
    const text = this.narrowed() ? (this.field()().value() ?? '').toLowerCase() : '';
    return this.timeZones.filter(({ label }) => label.toLowerCase().includes(text));
  });

  protected clear(): void {
    this.field()().value.set('');
  }
}

export const TIME_ZONE: OwnControl = {
  control: TimeZoneOptionComponent,
  rules: (field: SchemaPath<string>) => {
    const known = new Set([SYSTEM_TIME_ZONE, ...Intl.supportedValuesOf('timeZone')]);
    validate(field, ({ value }) => known.has(value()) ? undefined : { kind: 'requireMatch', message: 'Choose a time zone from the list.' });
  }
};
