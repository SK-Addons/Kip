import { Component, computed, ElementRef, inject, input, output } from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatTooltip } from '@angular/material/tooltip';
import { UnitsService } from '../../../../core/data/units.service';
import { dataPathOf, isOwn, type INotification } from '../../../../core/notifications/notifications.service';
import { FactTableComponent } from '../fact-table/fact-table.component';
import { NotificationActionsComponent } from '../notification-actions/notification-actions.component';
import { alarmFacts, joinedFacts } from '../notification-facts';
import { formatDuration, formatPosition } from '../notification-format';
import { injectReading } from '../notification-reading';
import { VesselFactsComponent } from '../vessel-facts/vessel-facts.component';
import { ZonedValueComponent } from '../zoned-value/zoned-value.component';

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
 * The card of a notification (NT-4), in two sizes. Small, it says what the notification gives. Large, it adds what KIP finds:
 * the value of its path over its zones, the other vessel, its data, and the alarm itself. Wherever it comes from, the card is
 * the same.
 *
 * @example <notification-card [item]="item" [now]="now()" [vessel]="nameOf(item.context)" />
 */
@Component({
  selector: 'notification-card',
  templateUrl: './notification-card.component.html',
  styleUrl: './notification-card.component.scss',
  imports: [FactTableComponent, MatIcon, MatIconButton, MatTooltip, NotificationActionsComponent, VesselFactsComponent, ZonedValueComponent]
})
export class NotificationCardComponent {
  public readonly item = input.required<INotification>();
  /** The present time, in ms: the panel has one clock for all its cards. */
  public readonly now = input.required<number>();
  /** The name of the vessel, when it is not ours. */
  public readonly vessel = input('');

  /** The large card: the same, with what KIP finds about it. */
  public readonly large = input(false);
  /** Large, the card opens in place, under itself: on a phone. Elsewhere, the panel widens. */
  public readonly inPlace = input(false);
  /** The user asks for the other size, on this card. */
  public readonly details = output<HTMLElement>();

  private readonly units = inject(UnitsService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  /** The path whose value the notification is about; null for another vessel. */
  private readonly path = computed(() => isOwn(this.item()) ? dataPathOf(this.item()) : null);
  private readonly reading = injectReading(this.path, this.large);
  protected readonly value = this.reading.value;
  /** What its value is: the display name of its path, else the path; null when the path has no value. */
  private readonly valueName = computed(() => this.value() && (this.value()!.displayName || this.path()!.replace('self.', '')));

  protected readonly level = computed(() => LEVELS[this.item().value.state] ?? LEVELS['normal']);
  /** The message as Signal K writes it. Any app can raise a notification without one: its path then says what it is. */
  protected readonly title = computed(() => this.item().value.message || this.valueName() || this.item().path.replace('notifications.', ''));
  protected readonly duration = computed(() => formatDuration(this.now() - Date.parse(this.item().since)));
  protected readonly place = computed(() => this.item().value.location ?? '');
  /** What the value is, unless the title says it already: nothing is written twice. */
  protected readonly valueLabel = computed(() => {
    const name = this.valueName();
    return name && !this.title().includes(name) ? name : '';
  });
  /** The vessel when it is not ours, else the position; then what the value is, unless the title says it already. */
  protected readonly where = computed(() => {
    const position = this.vessel() || this.place() ? null : formatPosition(this.item().value.position, this.units);
    return [this.vessel(), position?.join('  '), this.valueLabel()].filter(Boolean).join(' · ');
  });

  protected readonly alarm = computed(() => alarmFacts(this.item(), this.now()));
  /** The fields of the path's object, then what came with the notification. */
  protected readonly facts = computed(() => [...this.reading.fields(), ...joinedFacts(this.item(), this.units)]);

  protected askDetails(): void {
    this.details.emit(this.host);
  }
}
