import { Component, computed, input } from '@angular/core';
import type { IDynamicControl } from '../../core/interfaces/widgets-interface';
import { States } from '../../core/interfaces/signalk-interfaces';
import type { ITheme } from '../../core/services/app-service';
import { controlColors } from '../shared/control-colors';

/**
 * One zones panel row: path label with the notification message underneath (two
 * lines at most) and the state on the right, with the severity bar of the notifications menu (shared
 * state-bar style) on its left edge. Alarm blinks slowly and Emergency quickly, as in KIP.
 */
@Component({
  selector: 'zone-state-row',
  templateUrl: './zone-state-row.component.html',
  styleUrl: './zone-state-row.component.scss',
})
export class ZoneStateRowComponent {
  public readonly control = input.required<IDynamicControl>();
  public readonly theme = input<ITheme | null>(null);

  /** The control's colour: its label is drawn in it, as in KIP. */
  protected readonly colors = computed(() => controlColors(this.control().color, this.theme()));

  protected readonly state = computed(() => (this.control().notificationState ?? '').toLowerCase());

  /** State shown on the right: the Signal K state name, or '--' before any notification. */
  protected readonly label = computed(() => {
    const s = this.state();
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : '--';
  });

  protected readonly blink = computed(() => {
    const s = this.state();
    return s === States.Emergency ? 'blink-fast' : s === States.Alarm ? 'blink-slow' : '';
  });

  protected readonly ariaLabel = computed(() => {
    const c = this.control();
    const msg = c.notificationMessage ? `, ${c.notificationMessage}` : '';
    return `${c.ctrlLabel}: ${this.label()}${msg}`;
  });
}
