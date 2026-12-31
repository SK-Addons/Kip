import { FocusMonitor } from '@angular/cdk/a11y';
import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { afterNextRender, Component, computed, effect, ElementRef, inject, Injector, input, linkedSignal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { NotificationActionsService, type TNotificationAction } from '../../../../core/notifications/notification-actions.service';
import { isEmergency, type INotification } from '../../../../core/notifications/notifications.service';
import { AuthenticationService } from '../../../../core/session/authentication.service';
import { notificationButtons } from './notification-buttons';

/**
 * The buttons of a card, the same for an emergency and a notification (NT-6): the rarest on the left, the main one on the
 * right, and what the card projects at the end. Clearing an emergency asks for a confirmation.
 *
 * @example <notification-actions [item]="item()" [name]="title()" />
 */
@Component({
  selector: 'notification-actions',
  templateUrl: './notification-actions.component.html',
  styleUrl: './notification-actions.component.scss',
  imports: [MatButton, MatIcon]
})
export class NotificationActionsComponent {
  public readonly item = input.required<INotification>();
  /** What the notification is, for the screen readers: several cards have the same buttons. */
  public readonly name = input.required<string>();

  /** The server refuses the actions of a session that cannot write. */
  protected readonly canWrite = inject(AuthenticationService).canWrite;
  private readonly actions = inject(NotificationActionsService);
  private readonly injector = inject(Injector);
  private readonly focusMonitor = inject(FocusMonitor);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly phone = toSignal(inject(BreakpointObserver).observe(Breakpoints.XSmall));

  protected readonly buttons = computed(() => notificationButtons(this.item()));
  protected readonly emergency = computed(() => isEmergency(this.item()));
  /** Three buttons share the row without their icons. */
  protected readonly three = computed(() => Object.values(this.buttons()).every(button => button !== 'none'));
  protected readonly acknowledgeName = computed(() => {
    const done = this.buttons().acknowledge === 'done';
    if (this.emergency()) return done ? 'Alarm stopped' : 'Stop alarm';
    return done ? 'Acknowledged' : 'Acknowledge';
  });
  /** The word is shortened where there is no room for it. */
  protected readonly acknowledgeText = computed(() =>
    this.acknowledgeName() === 'Acknowledge' && (this.three() || this.phone()?.matches) ? 'Ack' : this.acknowledgeName());
  /** The emergency that Clear would clear, by its id. */
  private readonly clearable = computed(() => this.emergency() && this.buttons().clear === 'ready' ? this.item().value.id : undefined);
  /** Asks before it clears an emergency. Another one in this card, or one that can no longer be cleared, asks nothing. */
  protected readonly asking = linkedSignal({ source: this.clearable, computation: () => false });

  constructor() {
    // Before the card changes: a button that is disabled, or that goes, loses the focus, and Escape would no longer close
    // the side bar.
    effect(() => {
      const buttons = this.buttons();
      const focused = this.host.querySelector<HTMLElement>(':focus');
      const action = focused?.dataset['action'];
      if ((action === 'silence' || action === 'acknowledge') && buttons[action] !== 'ready') this.focusLast(focused!.matches(':focus-visible'));
    });
  }

  protected clear(): void {
    if (!this.emergency()) return this.run('Clear', 'clear');
    this.asking.set(true);
    this.focus('cancel');
  }

  protected cancel(): void {
    this.asking.set(false);
    this.focus('clear');
  }

  /** The button that had the keyboard focus goes: another one takes it. */
  private focus(action: 'cancel' | 'clear'): void {
    afterNextRender(() => this.host.querySelector<HTMLElement>(`[data-action="${action}"]`)?.focus(), { injector: this.injector });
  }

  /** Gives the focus to the last button that works: Details, which acts on nothing. After a click or a tap, without showing it. */
  private focusLast(visible: boolean): void {
    afterNextRender(() => {
      const last = Array.from(this.host.querySelectorAll<HTMLElement>('button:not(:disabled)')).at(-1);
      if (last) this.focusMonitor.focusVia(last, visible ? 'program' : 'mouse');
    }, { injector: this.injector });
  }

  protected confirm(): void {
    this.asking.set(false);
    this.run('Clear', 'clear');
    // The card stays until the server clears it, or when it refuses.
    this.focus('clear');
  }

  protected acknowledge(): void {
    this.run(this.emergency() ? 'Stop alarm' : 'Acknowledge', 'acknowledge');
  }

  protected run(label: string, action: TNotificationAction): void {
    void this.actions.run(label, action, [this.item()]);
  }
}
