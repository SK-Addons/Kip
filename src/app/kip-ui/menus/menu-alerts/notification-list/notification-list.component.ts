import { NgTemplateOutlet } from '@angular/common';
import { afterNextRender, Component, computed, DestroyRef, effect, ElementRef, inject, Injector, input, model, signal, untracked, viewChild } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatDivider } from '@angular/material/divider';
import { MatIcon } from '@angular/material/icon';
import { isEqual } from 'lodash-es';
import { AisProcessingService } from '../../../../core/data/ais-processing.service';
import { vesselName } from '../../../../core/data/vessel-name';
import { InputInUseService } from '../../../../core/input/input-in-use.service';
import { EmergenciesService } from '../../../../core/notifications/emergencies.service';
import { EMERGENCY_NAMES, type IEmergency } from '../../../../core/notifications/emergency';
import { NotificationActionsService } from '../../../../core/notifications/notification-actions.service';
import { isOwn, keyOf, NotificationsService, shortPathOf, type INotification } from '../../../../core/notifications/notifications.service';
import { AuthenticationService } from '../../../../core/session/authentication.service';
import { EmergencyCardComponent } from '../emergency-card/emergency-card.component';
import { notificationButtons } from '../notification-actions/notification-buttons';
import { SidebarsService } from '../../../../core/ui/sidebars.service';
import { NotificationCardComponent } from '../notification-card/notification-card.component';
import { orderNotifications, type TNotificationSort } from '../notification-order';

/** How often the durations of the cards are written again. */
const CLOCK_MS = 10_000;

/** What the list needs to scroll under the emergencies, in px: a card, and the start of the next one. */
const LIST_ROOM = 165;

const CARDS = 'emergency-card, notification-card';

/** What an empty list says. */
export interface IEmptyText {
  title: string;
  /** What the settings keep out of the list. */
  detail?: string;
}

/**
 * The cards of the notifications panel, in order (NT-5): the emergencies, the notifications of our boat, then those of the
 * other vessels. It works only while it is there: the panel draws it when it is open.
 *
 * @example <notification-list [sort]="sort()" [(wide)]="wide" [emptyText]="{ title: 'No active alerts' }" />
 */
@Component({
  selector: 'notification-list',
  templateUrl: './notification-list.component.html',
  styleUrl: './notification-list.component.scss',
  // What takes the keyboard focus comes out from under the emergencies. The list itself takes it when its last card goes.
  host: { tabindex: '-1', '[style.scroll-padding-top.px]': 'pinned() ? heights().urgent : null' },
  imports: [EmergencyCardComponent, NgTemplateOutlet, MatButton, MatDivider, MatIcon, NotificationCardComponent]
})
export class NotificationListComponent {
  public readonly sort = input.required<TNotificationSort>();
  /** What it says when it has nothing to show. */
  public readonly emptyText = input.required<IEmptyText>();
  /** The panel is wide, and all its cards are large. */
  public readonly wide = model(false);

  private readonly shown = inject(NotificationsService).shown;
  private readonly known = inject(EmergenciesService).emergencies;
  /** What our boat's sensors say, for its emergencies. */
  protected readonly situation = inject(EmergenciesService).ownSituation;
  private readonly actions = inject(NotificationActionsService);
  private readonly injector = inject(Injector);
  private readonly input = inject(InputInUseService);
  protected readonly canWrite = inject(AuthenticationService).canWrite;

  /** The name of each other vessel that has a notification. The AIS data starts to be read with the first of them. */
  private readonly names = computed<Record<string, string>>(() => {
    const contexts = new Set(this.shown().filter(item => !isOwn(item)).map(({ context }) => context));
    if (!contexts.size) return {};
    const targets = untracked(() => this.injector.get(AisProcessingService)).targets();
    return Object.fromEntries([...contexts].map(context => [context, vesselName(context, targets)]));
  }, { equal: isEqual });

  /** On a phone held upright, which has one width, a card opens in place, one at a time. */
  protected readonly inPlace = inject(SidebarsService).phoneUpright;
  private readonly opened = signal<string | null>(null);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected readonly keyOf = keyOf;
  protected readonly now = signal(Date.now());
  protected readonly empty = computed(() => this.shown().length === 0);
  protected readonly sections = computed(() => orderNotifications(this.shown(), this.sort(), context => this.names()[context]));
  /** The emergencies in the order of the panel, with what KIP knows of them. */
  protected readonly emergencies = computed(() => {
    const byKey = new Map(this.known().map(emergency => [keyOf(emergency.item), emergency]));
    return this.sections().emergencies.map(item => byKey.get(keyOf(item))).filter(emergency => emergency !== undefined);
  });
  protected readonly hasOthers = computed(() => this.sections().own.length > 0 || this.sections().others.length > 0);

  /** The card that takes the focus when the panel opens: the card, not a button, so that no key acts on an alert by accident. */
  protected readonly first = computed(() => {
    const { own, others } = this.sections();
    const item = this.emergencies()[0]?.item ?? own[0]?.items[0] ?? others[0]?.items[0];
    return item && keyOf(item);
  });

  private readonly urgent = viewChild<ElementRef<HTMLElement>>('urgent');
  /** The room of the list, and the height of the emergencies. */
  protected readonly heights = signal({ room: 0, urgent: 0 }, { equal: isEqual });
  /** In the wide panel, the emergencies stay in place while the list scrolls; only when they all fit, as none may be hidden. */
  protected readonly pinned = computed(() => {
    const { room, urgent } = this.heights();
    return this.wide() && !this.inPlace() && this.emergencies().length > 0 && urgent + (this.hasOthers() ? LIST_ROOM : 0) <= room;
  });

  /** What Silence all silences: our boat's only, as the server's own `silenceAll` acts on every vessel. */
  protected readonly toSilence = computed(() => this.shown().filter(item => notificationButtons(item).silence === 'ready'));

  constructor() {
    const clock = setInterval(() => this.now.set(Date.now()), CLOCK_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(clock));
    // Before the list changes: what goes, moves or is disabled loses the focus, and Escape would no longer close the side bar.
    effect(() => {
      this.sections();
      this.emergencies();
      this.toSilence();
      const focused = document.activeElement;
      if (this.input.isTouch() || !(focused instanceof HTMLElement) || !this.host.contains(focused)) return;
      this.keepFocus(focused);
    });
    effect(onCleanup => {
      const urgent = this.urgent()?.nativeElement;
      if (!urgent) return;
      const observer = new ResizeObserver(() => this.measure(urgent));
      observer.observe(urgent);
      observer.observe(this.host);
      onCleanup(() => observer.disconnect());
    });
  }

  /** Once the list has changed, gives the focus back to what had it if it lost it, else to the nearest card, else to the list. */
  private keepFocus(focused: HTMLElement): void {
    const before = this.cards();
    const card = focused.closest<HTMLElement>(CARDS);
    // From a card, the next one takes its place; from Silence all, the last one above it.
    const above = before.filter(other => other !== card && other.compareDocumentPosition(focused) & Node.DOCUMENT_POSITION_FOLLOWING).reverse();
    const below = before.filter(other => other !== card && other.compareDocumentPosition(focused) & Node.DOCUMENT_POSITION_PRECEDING);
    afterNextRender(() => {
      const active = document.activeElement;
      const works = focused.isConnected && !focused.matches(':disabled');
      if (active === focused ? works : active && active !== document.body) return;
      const next = card ? [card, ...below, ...above] : [...above, ...below];
      (works ? focused : next.find(other => other.isConnected) ?? this.cards()[0] ?? this.host).focus();
    }, { injector: this.injector });
  }

  private cards(): HTMLElement[] {
    return Array.from(this.host.querySelectorAll<HTMLElement>(CARDS));
  }

  /** The name of the vessel of a notification; empty for ours. */
  protected vesselOf(item: INotification): string {
    return this.names()[item.context] ?? '';
  }

  /** What a screen reader says of a new emergency: what it is, and of which vessel when it is not ours. */
  protected announcementOf({ type, item }: IEmergency): string {
    return [type ? EMERGENCY_NAMES[type] : item.value.message || shortPathOf(item), this.vesselOf(item)].filter(Boolean).join(', ');
  }

  protected isLarge(item: INotification): boolean {
    return this.inPlace() ? this.opened() === keyOf(item) : this.wide();
  }

  /** Changes the size of a card, or of all of them with the panel. The one that was touched stays under the finger. */
  protected toggleDetails(item: INotification, card: HTMLElement): void {
    const top = card.getBoundingClientRect().top;
    if (this.inPlace()) this.opened.update(key => key === keyOf(item) ? null : keyOf(item));
    else this.wide.update(wide => !wide);
    afterNextRender(() => {
      this.host.scrollTop += card.getBoundingClientRect().top - top;
      this.uncover(card);
    }, { injector: this.injector });
  }

  /** Brings a card out from under the emergencies, when they stay in place over the list. */
  private uncover(card: HTMLElement): void {
    const urgent = this.urgent()?.nativeElement;
    if (!urgent || urgent.contains(card)) return;
    this.measure(urgent);
    if (!this.pinned()) return;
    const hidden = this.host.getBoundingClientRect().top + urgent.offsetHeight - card.getBoundingClientRect().top;
    if (hidden > 0) this.host.scrollTop -= hidden;
  }

  private measure(urgent: HTMLElement): void {
    this.heights.set({ room: this.host.clientHeight, urgent: urgent.offsetHeight });
  }

  protected silenceAll(): void {
    void this.actions.run('Silence all', 'silence', this.toSilence());
  }
}
