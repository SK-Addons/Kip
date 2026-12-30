import { Component, input } from '@angular/core';

/** A line of a table: what it is, and its value. */
export interface IFact {
  name: string;
  value: string;
}

/**
 * The small table of the cards: the name, dim, then the value, one line each (NT-8). A line break in a value is kept.
 *
 * @example <fact-table [facts]="[{ name: 'Call sign', value: 'VE4GHJ' }]" />
 */
@Component({
  selector: 'fact-table',
  templateUrl: './fact-table.component.html',
  styleUrl: './fact-table.component.scss',
  host: { '[class]': 'size()' }
})
export class FactTableComponent {
  public readonly facts = input.required<readonly IFact[]>();
  /** Large, to be read out on the radio. */
  public readonly size = input<'small' | 'medium' | 'large'>('small');
}
