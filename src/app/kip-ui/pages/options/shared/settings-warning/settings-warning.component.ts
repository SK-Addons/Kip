import { booleanAttribute, Component, input } from '@angular/core';
import { MatIcon } from '@angular/material/icon';

/**
 * Why settings are greyed or do not work now: a warning icon, then the text. A section's text by default; under a
 * switch (`control`), a control's hint, smaller and closer to it.
 *
 * @example
 * <settings-warning>KIP history is not available: enable the KIP plugin on your Signal K server to use it.</settings-warning>
 * <settings-dependent><settings-warning control>KIP isn't receiving sun data from Signal K.</settings-warning></settings-dependent>
 */
@Component({
  selector: 'settings-warning',
  templateUrl: './settings-warning.component.html',
  styleUrl: './settings-warning.component.scss',
  imports: [MatIcon],
  host: { '[class.control]': 'control()' }
})
export class SettingsWarningComponent {
  /** The warning of one control, under it: a control's hint instead of a section's text. */
  public readonly control = input(false, { transform: booleanAttribute });
}
