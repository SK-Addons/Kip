import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { computed, inject, Service, signal, WritableSignal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DashboardService } from './dashboard.service';
import { DragStateService } from './drag-state.service';
import { SettingsService } from './settings.service';
import { map } from 'rxjs';

/**
 * The two side bars: actions on the right, notifications on the left. At most one is open, and neither opens while the
 * dashboard is edited or something is dragged. The notifications do not open while they are disabled in the settings:
 * every way to open them (swipe, keyboard shortcut, alarm button) comes through here. Swipes only work where
 * `swipesEnabled` says so.
 *
 * @example
 * inject(SidebarsService).toggleNotifications();
 */
@Service()
export class SidebarsService {
  private readonly _dashboard = inject(DashboardService);
  private readonly _drag = inject(DragStateService);
  private readonly _phonePortrait = toSignal(inject(BreakpointObserver).observe(Breakpoints.HandsetPortrait));
  private readonly _settings = inject(SettingsService);
  private readonly _notificationsDisabled = toSignal(
    this._settings.getNotificationServiceConfigAsO().pipe(map(config => config.disableNotifications)),
    { initialValue: this._settings.getNotificationConfig().disableNotifications }
  );

  public readonly actionsOpen = signal(false);
  public readonly notificationsOpen = signal(false);
  /**
   * Swipes open and close the bars on a dashboard, and close or switch a bar that is open on any page. On the other
   * pages they are off: a drag there is for the page (fields, sliders, scrolling), and the page has its own close button.
   */
  public readonly swipesEnabled = computed(() =>
    this._dashboard.isDashboardPage() || this.actionsOpen() || this.notificationsOpen()
  );

  /** Opens or closes the actions. On a phone held upright, only opens them. */
  public toggleActions(): void {
    this.toggle(this.actionsOpen, this.notificationsOpen);
  }

  /** Opens or closes the notifications. On a phone held upright, only opens them. Never while they are disabled. */
  public toggleNotifications(): void {
    if (this._notificationsDisabled()) return;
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
