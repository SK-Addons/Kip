import { Component, input } from '@angular/core';
import { MatIcon } from '@angular/material/icon';

/**
 * A row to click in a segmented list: an icon, its name (the text of the button) over a detail when it has one, and at the end what the click does,
 * `more_vert` for its actions or `chevron_right` for a page. On a button, so the keyboard and `disabled` work as on any
 * button; the page says what the click does. The rows of a list follow each other in one parent, 2px apart
 * (`settings-section`, or `segmented-list.list`): the first and the last button of the parent round the list's corners.
 *
 * @example
 * <button list-row icon="dashboard" detail="Default template" [selected]="true" aria-haspopup="dialog" (click)="openActions()">Cruise</button>
 */
@Component({
  // The button itself is the row: a component inside a button, or around it, would break the corners of the list.
  selector: 'button[list-row]',
  templateUrl: './list-row.component.html',
  styleUrl: './list-row.component.scss',
  imports: [MatIcon],
  host: { type: 'button', '[class.selected]': 'selected()', '[attr.aria-current]': 'selected() ? "true" : null' }
})
export class ListRowComponent {
  /** The Material Symbol of what the row is. */
  public readonly icon = input.required<string>();
  /** What the row is, under its name. */
  public readonly detail = input<string>();
  /** The Material Symbol of what the click does. */
  public readonly endIcon = input<'more_vert' | 'chevron_right'>('more_vert');
  /** The current one of the list, such as the open profile: marked for screen readers too. */
  public readonly selected = input(false);
}
