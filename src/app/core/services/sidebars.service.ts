import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { inject, Service, signal, WritableSignal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DashboardService } from './dashboard.service';
import { DragStateService } from './drag-state.service';

/**
 * The two side bars: actions on the right, notifications on the left. At most one is open, and neither opens while the
 * dashboard is edited or something is dragged.
 *
 * @example
 * inject(SidebarsService).toggleNotifications();
 */
@Service()
export class SidebarsService {
  private readonly _dashboard = inject(DashboardService);
  private readonly _drag = inject(DragStateService);
  private readonly _phonePortrait = toSignal(inject(BreakpointObserver).observe(Breakpoints.HandsetPortrait));

  public readonly actionsOpen = signal(false);
  public readonly notificationsOpen = signal(false);

  /** Opens or closes the actions. On a phone held upright, only opens them. */
  public toggleActions(): void {
    this.toggle(this.actionsOpen, this.notificationsOpen);
  }

  /** Opens or closes the notifications. On a phone held upright, only opens them. */
  public toggleNotifications(): void {
    this.toggle(this.notificationsOpen, this.actionsOpen);
  }

  public close(): void {
    this.actionsOpen.set(false);
    this.notificationsOpen.set(false);
  }

  private toggle(bar: WritableSignal<boolean>, other: WritableSignal<boolean>): void {
    if (this._dashboard.isEditMode() || this._drag.isDragging()) return;
    other.set(false);
    bar.update(isOpen => !isOpen || !!this._phonePortrait()?.matches);
  }
}
