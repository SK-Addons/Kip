import { Component, computed, inject, input } from '@angular/core';
import { ThemeService } from '../../core/theme/theme.service';

/**
 * Theme colour name with a swatch in front, for the colour selects' options and trigger.
 * The swatch uses the live theme CSS variable, so it shows the colour as the widget will.
 */
@Component({
  selector: 'color-option',
  templateUrl: './color-option.component.html',
  styleUrl: './color-option.component.scss'
})
export class ColorOptionComponent {
  private readonly themeService = inject(ThemeService);
  /** Theme colour value, e.g. 'blue' or 'contrast' */
  public readonly value = input<string | null | undefined>();

  protected readonly label = computed(() =>
    this.themeService.configurableThemeColors.find(c => c.value === this.value())?.label ?? this.value() ?? ''
  );
  protected readonly swatchColor = computed(() => `var(--kip-${this.value()}-color)`);
}
