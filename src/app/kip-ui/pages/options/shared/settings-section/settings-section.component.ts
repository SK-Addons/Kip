import { Component, input } from '@angular/core';

let nextId = 0;

/**
 * A group of settings on a tab of the Options page: its title, a text when the group needs one, why its settings do
 * not work now (a `settings-warning` in it goes there), then its settings as a Material 3 segmented list, one
 * `settings-item` per setting.
 *
 * @example
 * <settings-section label="Night mode" text="Night mode keeps the screen readable in the dark.">
 *   <settings-item>…</settings-item>
 *   <settings-item>…</settings-item>
 * </settings-section>
 */
@Component({
  selector: 'settings-section',
  templateUrl: './settings-section.component.html',
  styleUrl: './settings-section.component.scss',
  host: { role: 'group', '[attr.aria-labelledby]': 'label() ? titleId : null', '[attr.aria-label]': 'label() ? null : name()' }
})
export class SettingsSectionComponent {
  /** The title of the group; none when something above names it, such as a switch of lists. */
  public readonly label = input<string>();
  /** What the group is called for a screen reader, when it has no title. */
  public readonly name = input<string>();
  /** What the group is for, under its title. */
  public readonly text = input<string>();

  protected readonly titleId = `settings-section-title-${nextId++}`;
}
