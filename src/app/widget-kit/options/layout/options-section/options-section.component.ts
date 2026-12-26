import { afterNextRender, booleanAttribute, Component, computed, type ElementRef, inject, Injector, input, viewChild } from '@angular/core';
import { FormField, type FieldTree } from '@angular/forms/signals';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { ErrorLabelComponent } from '../error-label/error-label.component';

let nextId = 0;

/**
 * A titled box of options: a 48px title bar, then its content. Its title can be a checkbox (`field`): off, the content is
 * not shown. With an error inside, its title and its outline take the error colour, so the user sees which section to look
 * at. Disabled, its title is dimmed and it says why (`disabledHint`).
 *
 * @example
 * <options-section label="Background Graph" [field]="form.showMiniChart" [invalid]="invalid()">
 *   <options-grid>…</options-grid>
 * </options-section>
 */
@Component({
  selector: 'options-section',
  templateUrl: './options-section.component.html',
  styleUrl: './options-section.component.scss',
  imports: [ErrorLabelComponent, FormField, MatCheckboxModule, MatIconModule],
  host: { '[class.invalid]': 'invalid()', '[class.disabled]': 'isDisabled()', '[class.flat]': 'flat()' }
})
export class OptionsSectionComponent {
  /** The title of the section. */
  public readonly label = input.required<string>();
  /** A boolean that the title sets, as a checkbox: off, the content is not shown. */
  public readonly field = input<FieldTree<boolean>>();
  /**
   * A short explanation at the top of the section, shown even while its checkbox is off: the section's text, or with a
   * checkbox, the checkbox's hint, under its label.
   */
  public readonly hint = input<string>();
  /** An option of the section has an error. */
  public readonly invalid = input(false);
  /** The section cannot be changed now. A checkbox takes it from its field. */
  public readonly disabled = input(false);
  /** Why the section cannot be changed, shown in it while it is disabled. */
  public readonly disabledHint = input<string>();
  /** Without its outline: the title on the tab, the content set 16px in. */
  public readonly flat = input(false, { transform: booleanAttribute });

  protected readonly hintId = `options-section-hint-${nextId++}`;
  protected readonly isDisabled = computed(() => this.field()?.().disabled() ?? this.disabled());
  /** The content is shown: no checkbox, or it is on. */
  protected readonly open = computed(() => this.field()?.().value() ?? true);

  private readonly title = viewChild.required<ElementRef<HTMLElement>>('title');
  private readonly injector = inject(Injector);

  /** The content just opened or closed: the title stays in view, where the user tapped it. */
  protected keepTitleInView(): void {
    afterNextRender(() => this.title().nativeElement.scrollIntoView({ block: 'nearest' }), { injector: this.injector });
  }
}
