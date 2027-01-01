import { applyEach, type SchemaPath, type SchemaPathTree } from '@angular/forms/signals';
import type { DataService } from '../../../core/data/data.service';
import type { UnitsService } from '../../../core/data/units.service';
import { type ListItem, type ListOption, type PathSettings, valueAt, type WidgetOption } from '../../../core/widget/widget-options';
import { widgetOptionRules } from '../option-kinds';
import { openPath, type PathChoice, pathRules } from '../path-option/path-rules';

/**
 * The rules of a list: those of the options and of the path of each item. To call in the form's schema.
 *
 * @param list The list in the schema.
 * @param option The list as the widget declares it.
 * @param choice Which paths the user may choose now.
 * @param data The live data.
 * @param opened The items as the form opened them.
 * @example listRules(config.controls, CONTROLS, () => choice(), data, saved.controls)
 */
export function listRules(list: SchemaPath<ListItem[]>, option: ListOption, choice: () => PathChoice, data: DataService, opened: readonly ListItem[] = []): void {
  applyEach(list, item => {
    widgetOptionRules(item, option.options.filter((entry): entry is WidgetOption => entry.kind !== 'path'));
    for (const entry of option.options) {
      if (entry.kind !== 'path') continue;
      const path = valueAt<SchemaPathTree<PathSettings>>(item, entry.key);
      pathRules(path, valueOf => entry.spec(valueOf(item as SchemaPath<ListItem>)), choice, data, valueOf => {
        const before = opened.find(({ id }) => id === valueOf(item as SchemaPath<ListItem>).id);
        return before && { path: valueAt<PathSettings>(before, entry.key).path, canWait: true };
      });
    }
  });
}

/**
 * Saved items, ready to edit: an option added since has the value of a new item, and their paths are made ready (`openPath`).
 *
 * @param items The saved items.
 * @param option The list as the widget declares it.
 * @param data The live data.
 * @param units Gives the units of the paths.
 * @returns The items to edit.
 * @example field().value.update(items => openItems(items, CONTROLS, data, units))
 */
export function openItems(items: ListItem[], option: ListOption, data: DataService, units: UnitsService): ListItem[] {
  const paths = option.options.filter(entry => entry.kind === 'path');
  return items.map(item => ({
    ...structuredClone(option.newItem),
    ...item,
    ...Object.fromEntries(paths.map(({ key, spec }) => [key, openPath(valueAt<PathSettings>(item, key), spec(item), data, units)]))
  }));
}
