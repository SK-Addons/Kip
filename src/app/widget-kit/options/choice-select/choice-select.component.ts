import { booleanAttribute, Component, computed, input, output } from '@angular/core';
import { FormField, type FieldTree } from '@angular/forms/signals';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { ChoiceItemComponent } from '../choice-item/choice-item.component';
import type { ChoiceGroup } from './choices';

/**
 * A field to choose in a short list whose choices need a word of explanation, such as a source or a unit: each one is its
 * name over what it is, and the field shows the name alone. To search a long list, such as the paths, an autocomplete.
 *
 * @example <choice-select label="Source" [field]="field().source" [groups]="sources()" [hint]="sourceHint()" />
 */
@Component({
  selector: 'choice-select',
  templateUrl: './choice-select.component.html',
  styleUrl: './choice-select.component.scss',
  imports: [ChoiceItemComponent, FormField, MatFormFieldModule, MatSelectModule]
})
export class ChoiceSelectComponent {
  public readonly field = input.required<FieldTree<string | null>>();
  /** The choices. The title of a group shows only when there are several. */
  public readonly groups = input.required<readonly ChoiceGroup[]>();
  /** The label of the field; without one, `labelledBy` names it. */
  public readonly label = input<string>();
  /** The id of the element that names the field. */
  public readonly labelledBy = input<string>();
  /** A short explanation under the field. */
  public readonly hint = input<string>();
  /** In a row: no line under the field for a hint or an error, which the row shows, and a list wider than it. */
  public readonly compact = input(false, { transform: booleanAttribute });
  /** The value the user has just chosen. */
  public readonly chosen = output<string>();

  protected readonly error = computed(() => this.field()().errors()[0]?.message);
  protected readonly chosenName = computed(() => {
    const value = this.field()().value();
    return this.groups().flatMap(({ choices }) => choices).find(choice => choice.value === value)?.name ?? '';
  });
}
