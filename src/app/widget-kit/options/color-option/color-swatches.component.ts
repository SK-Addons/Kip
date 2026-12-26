import { Component, computed, ElementRef, input, model, viewChildren } from '@angular/core';
import type { FormValueControl } from '@angular/forms/signals';

/** A colour to choose: its value in the config, and its name. */
export interface SwatchColor {
  value: string;
  label: string;
}

/**
 * The theme's colours as a row of round swatches, one chosen: a radio group, with the arrow keys moving the choice. Each
 * swatch shows the live theme colour (`--kip-<value>-color`), as the widget will. Bound with `[formField]`.
 *
 * @example <color-swatches [formField]="field" [colors]="colors" label="Color" />
 */
@Component({
  selector: 'color-swatches',
  templateUrl: './color-swatches.component.html',
  styleUrl: './color-swatches.component.scss',
  host: { role: 'radiogroup', '[attr.aria-label]': 'label()', '[attr.aria-disabled]': 'disabled() || null' }
})
export class ColorSwatchesComponent implements FormValueControl<string> {
  public readonly value = model('');
  public readonly disabled = input(false);
  public readonly colors = input.required<readonly SwatchColor[]>();
  /** What the group sets, for a screen reader. */
  public readonly label = input.required<string>();

  /** The swatch that takes the focus: the chosen one, or the first. */
  protected readonly focusable = computed(() => Math.max(0, this.colors().findIndex(color => color.value === this.value())));
  private readonly swatches = viewChildren<ElementRef<HTMLButtonElement>>('swatch');

  protected choose(index: number): void {
    if (this.disabled()) return;
    this.value.set(this.colors()[index].value);
  }

  /** Arrows move the choice, as in any radio group, around the row. */
  protected onKey(event: KeyboardEvent, index: number): void {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = (index + step + this.colors().length) % this.colors().length;
    this.choose(next);
    this.swatches()[next]?.nativeElement.focus();
  }

  /** Save with an error puts the focus here: on the chosen swatch. */
  public focus(options?: FocusOptions): void {
    this.swatches()[this.focusable()]?.nativeElement.focus(options);
  }
}
