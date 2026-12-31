import { Component, computed, input } from '@angular/core';
import type { ITheme } from '../../../core/theme/theme.service';
import { controlColors } from '../../../widget-kit/controls/control-colors';

/** A row as it is shown: what the user set, and the notification of its path. */
export interface ZoneRow {
  label: string;
  /** Name of its theme colour. */
  color: string;
  /** Undefined before any notification. */
  state?: string;
  message?: string;
}

/**
 * One zones panel row: path label with the notification message underneath (two
 * lines at most) and the state on the right, with the severity bar of the notifications menu (the global
 * `kip-state-…` classes) on its left edge. Alarm blinks slowly and Emergency quickly, as in KIP.
 */
@Component({
  selector: 'zone-state-row',
  templateUrl: './zone-state-row.component.html',
  styleUrl: './zone-state-row.component.scss',
})
export class ZoneStateRowComponent {
  public readonly control = input.required<ZoneRow>();
  public readonly theme = input<ITheme | null>(null);

  /** The control's colour: its label is drawn in it, as in KIP. */
  protected readonly colors = computed(() => controlColors(this.control().color, this.theme()));

  protected readonly state = computed(() => (this.control().state ?? '').toLowerCase());

  /** State shown on the right: the Signal K state name, or '--' before any notification. */
  protected readonly label = computed(() => {
    const s = this.state();
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : '--';
  });

  protected readonly ariaLabel = computed(() => {
    const c = this.control();
    const msg = c.message ? `, ${c.message}` : '';
    return `${c.label}: ${this.label()}${msg}`;
  });
}
