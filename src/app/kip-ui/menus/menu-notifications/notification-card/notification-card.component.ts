import { Component, computed, inject, input } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatIcon } from '@angular/material/icon';
import { of, switchMap } from 'rxjs';
import { DataService } from '../../../../core/data/data.service';
import { UnitsService } from '../../../../core/data/units.service';
import { dataPathOf, isOwn, type INotification } from '../../../../core/notifications/notifications.service';
import { NotificationActionsComponent } from '../notification-actions/notification-actions.component';
import { formatDuration, formatPosition } from '../notification-format';

/** The icon of each level, and how the screen readers say it. The others have the last ones. */
const LEVELS: Record<string, { icon: string; label: string }> = {
  emergency: { icon: 'emergency_home', label: 'Emergency' },
  alarm: { icon: 'error', label: 'Alarm' },
  warn: { icon: 'warning', label: 'Warning' },
  alert: { icon: 'report', label: 'Alert' },
  nominal: { icon: 'info', label: 'Nominal' },
  normal: { icon: 'info', label: 'Normal' }
};

/**
 * The card of a notification (NT-4): what it says, for how long, and where. Wherever it comes from, the card is the same.
 *
 * @example <notification-card [item]="item" [now]="now()" [vessel]="nameOf(item.context)" />
 */
@Component({
  selector: 'notification-card',
  templateUrl: './notification-card.component.html',
  styleUrl: './notification-card.component.scss',
  imports: [MatIcon, NotificationActionsComponent]
})
export class NotificationCardComponent {
  public readonly item = input.required<INotification>();
  /** The present time, in ms: the panel has one clock for all its cards. */
  public readonly now = input.required<number>();
  /** The name of the vessel, when it is not ours. */
  public readonly vessel = input('');

  private readonly data = inject(DataService);
  private readonly units = inject(UnitsService);

  /** The path whose value the notification is about; null for another vessel. */
  private readonly path = computed(() => isOwn(this.item()) ? dataPathOf(this.item()) : null);
  private readonly reading = toSignal(toObservable(this.path).pipe(switchMap(path => path === null ? of(null) : this.data.readPath(path))), { initialValue: null });
  /** What its path is called: its display name, else the path; null when the path has no value. */
  private readonly valueName = computed(() => {
    const reading = this.reading();
    if (reading === null || reading.data.value === null || reading.data.value === undefined) return null;
    return reading.meta?.displayName || this.path()!.replace('self.', '');
  });

  protected readonly level = computed(() => LEVELS[this.item().value.state] ?? LEVELS['normal']);
  /** The message as Signal K writes it. Any app can raise a notification without one: its path then says what it is. */
  protected readonly title = computed(() => this.item().value.message || this.valueName() || this.item().path.replace('notifications.', ''));
  protected readonly duration = computed(() => formatDuration(this.now() - Date.parse(this.item().since)));
  protected readonly place = computed(() => this.item().value.location ?? '');
  /** The vessel when it is not ours, else the position; then what the value is, unless the title says it already. */
  protected readonly where = computed(() => {
    const position = this.vessel() || this.place() ? null : formatPosition(this.item().value.position, this.units);
    const name = this.valueName();
    return [this.vessel(), position?.join('  '), name && !this.title().includes(name) ? name : ''].filter(Boolean).join(' · ');
  });
}
