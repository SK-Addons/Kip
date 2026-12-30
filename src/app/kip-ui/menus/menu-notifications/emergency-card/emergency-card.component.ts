import { Component, computed, ElementRef, inject, input, output, signal } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { UnitsService } from '../../../../core/data/units.service';
import type { IOwnSituation } from '../../../../core/notifications/emergencies.service';
import type { IEmergency } from '../../../../core/notifications/emergency';
import { dataPathOf, isAcknowledged } from '../../../../core/notifications/notifications.service';
import { DetailsButtonComponent } from '../details-button/details-button.component';
import { FactTableComponent } from '../fact-table/fact-table.component';
import { NotificationActionsComponent } from '../notification-actions/notification-actions.component';
import { formatDuration } from '../notification-format';
import { injectReading } from '../notification-reading';
import { ZonesBarComponent } from '../zones-bar/zones-bar.component';
import { emergencyView } from './emergency-view';

/**
 * The card of an emergency (NT-1 to NT-3): who, what, for how long, and where. Large, or at once for our boat and a beacon,
 * it has the detail to talk about it on the radio.
 *
 * @example <emergency-card [emergency]="emergency" [situation]="situation()" [now]="now()" [vessel]="nameOf(context)" />
 */
@Component({
  selector: 'emergency-card',
  templateUrl: './emergency-card.component.html',
  styleUrl: './emergency-card.component.scss',
  imports: [DetailsButtonComponent, FactTableComponent, MatIcon, NotificationActionsComponent, ZonesBarComponent]
})
export class EmergencyCardComponent {
  public readonly emergency = input.required<IEmergency>();
  /** What our boat's sensors say now. */
  public readonly situation = input.required<IOwnSituation>();
  /** The present time, in ms: the panel has one clock for all its cards. */
  public readonly now = input.required<number>();
  /** The name of the vessel, when it is not ours. */
  public readonly vessel = input('');
  public readonly large = input(false);
  /** Large, the card opens in place, under itself: on a phone held upright. Elsewhere, the panel widens. */
  public readonly inPlace = input(false);
  /** The user asks for the other size, on this card. */
  public readonly details = output<HTMLElement>();

  private readonly units = inject(UnitsService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected readonly item = computed(() => this.emergency().item);
  /** The path whose value an emergency of no known type of our boat may be about. */
  private readonly path = computed(() => {
    const { type, source, item } = this.emergency();
    return !type && source === 'own' ? dataPathOf(item) : null;
  });
  private readonly reading = injectReading(this.path, signal(false)).value;
  private readonly pathName = computed(() => this.reading()?.displayName || this.item().path.replace('notifications.', ''));

  protected readonly view = computed(() => emergencyView({
    emergency: this.emergency(), vessel: this.vessel(), situation: this.situation(), reading: this.reading(), pathName: this.pathName(), large: this.large(), now: this.now()
  }, this.units));
  protected readonly name = computed(() => [this.view().heading, this.view().title].filter(Boolean).join(', '));
  protected readonly duration = computed(() => formatDuration(this.now() - Date.parse(this.item().since)));
  protected readonly waits = computed(() => !isAcknowledged(this.item()));
  /** The value over its zones: once large, as the first call only needs the number. */
  protected readonly zoned = computed(() => this.large() ? this.reading() : null);
  /** A far distance: it has more digits than a phone has room for. */
  protected readonly longFigures = computed(() => this.view().figures.some(({ value }) => value.replace(/\D/g, '').length > 3));
  protected readonly boxSize = computed(() => this.view().readOut ? 'large' : this.large() && !this.inPlace() ? 'medium' : 'small');
  /** A phone shows a man overboard of our boat, or a beacon, all at once. */
  protected readonly hasDetails = computed(() => {
    const { source, type } = this.emergency();
    return !this.inPlace() || !(source === 'beacon' || (source === 'own' && type === 'mob'));
  });

  protected askDetails(): void {
    this.details.emit(this.host);
  }
}
