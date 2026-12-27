import { computed, DestroyRef, effect, inject, linkedSignal, untracked, type Signal } from '@angular/core';
import { form, type FieldTree, type SchemaOrSchemaFn } from '@angular/forms/signals';
import { ConfigService } from './config.service';
import type { IKipSettings, TSettingKey } from './config-settings';

/** The keys whose value differs from the saved one, with their new value; null when none does. */
function changesOf<T extends object>(value: T, saved: T): Partial<T> | null {
  const changed = (Object.keys(value) as (keyof T)[]).filter(key => !Object.is(value[key], saved[key]));
  return changed.length ? Object.fromEntries(changed.map(key => [key, value[key]])) as Partial<T> : null;
}

/** The values of these keys only. */
function pick<T extends object>(value: T, keys: readonly (keyof T)[]): Partial<T> {
  return Object.fromEntries(keys.map(key => [key, value[key]])) as Partial<T>;
}

/** The same value for each key, compared as signals compare them. */
const sameValues = <T extends object>(a: T, b: T): boolean => changesOf(a, b) === null;

/**
 * A form whose every valid change is saved at once, for a page without a Save button. The form shows `saved`; a
 * value the user changes is handed to `save` as soon as its field is valid, and an invalid value stays in the form,
 * unsaved, until the user fixes it: the other fields are saved meanwhile. A value that needs another one says so in
 * its own rule (`validate`). Once saved, the form shows what was kept: a value the store refuses goes
 * back to the saved one. A value changed elsewhere shows in its field; the other fields keep what the user is
 * changing. A field that writes to the form later (`debounce(path, 'blur')`) is saved too when the form goes, the page
 * closing before the user leaves the field. Call it in an injection context, such as a component's field.
 *
 * @param saved The values as they are saved, one field each. Each value is replaced, never changed in place.
 * @param save Saves the values the user changed, at once (`saved` shows the result when it returns).
 * @param schema The form's rules: what is required, what is disabled, when a field writes to the form.
 * @returns The form, to bind its fields to controls with `[formField]`.
 * @example
 * const saved = computed(() => ({ unsubscribe: localConfig.unsubscribeRemoteSources() }));
 * protected readonly form = liveForm(saved, ({ unsubscribe }) => localConfig.setUnsubscribeRemoteSources(unsubscribe!));
 */
export function liveForm<T extends object>(saved: Signal<T>, save: (changes: Partial<T>) => void, schema?: SchemaOrSchemaFn<T>): FieldTree<T> {
  const values = computed(() => saved(), { equal: sameValues });
  // A value saved elsewhere replaces only its own field: what the user is changing in the others stays.
  const model = linkedSignal<T, T>({
    source: values,
    computation: (next, previous) => previous ? { ...previous.value, ...changesOf(next, previous.source) } : next
  });
  const fields = schema ? form(model, schema) : form(model);
  const field = (key: keyof T) => (fields as unknown as Record<keyof T, FieldTree<unknown>>)[key];
  const saveValid = (value: T): void => {
    const changed = changesOf(value, values());
    if (!changed) return;
    const keys = Object.keys(changed) as (keyof T)[];
    const ready = keys.filter(key => field(key)().valid());
    if (!ready.length) return;
    save(pick(value, ready));
    // What was saved shows as the store kept it; what waits stays as the user left it.
    model.set({ ...values(), ...pick(value, keys.filter(key => !ready.includes(key))) });
  };
  effect(() => {
    const value = model();
    untracked(() => saveValid(value));
  });
  // What a debounced field still holds goes to the form first, then is saved as any change. A parent's control value
  // leaves out its children's: each value is read from its own field.
  inject(DestroyRef).onDestroy(() => untracked(() => {
    const keys = Object.keys(model()) as (keyof T)[];
    model.set(Object.fromEntries(keys.map(key => [key, field(key)().controlValue()])) as T);
    saveValid(model());
  }));
  return fields;
}

/**
 * A form over some of KIP's settings, each valid change saved at once through `ConfigService` (`liveForm`).
 *
 * @param keys The settings the form shows.
 * @param schema The form's rules.
 * @returns The form, one field per setting.
 * @example
 * protected readonly form = settingsForm(['splitShellEnabled', 'splitShellSide']);
 * // <mat-slide-toggle [formField]="form.splitShellEnabled">Chartplotter mode</mat-slide-toggle>
 */
export function settingsForm<K extends TSettingKey>(keys: readonly K[], schema?: SchemaOrSchemaFn<Pick<IKipSettings, K>>): FieldTree<Pick<IKipSettings, K>> {
  const config = inject(ConfigService);
  const saved = computed(() => Object.fromEntries(keys.map(key => [key, config.settings[key]()])) as Pick<IKipSettings, K>);
  return liveForm(saved, changes => config.setSettings(changes), schema);
}
