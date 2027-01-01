import { Component, input } from '@angular/core';

/**
 * A choice of a list or a menu: its name over what it is. Every list of choices with descriptions has it: paths, sources,
 * units. In a `mat-select`, give the name alone to its `mat-select-trigger`: closed, the field shows nothing else.
 *
 * @example <mat-option [value]="item.path"><choice-item [name]="item.path" [what]="item.description" /></mat-option>
 */
@Component({
  selector: 'choice-item',
  templateUrl: './choice-item.component.html',
  styleUrl: './choice-item.component.scss'
})
export class ChoiceItemComponent {
  public readonly name = input.required<string>();
  /** What it is, in a few words. */
  public readonly what = input<string>();
}
