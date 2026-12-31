import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { computed, inject, linkedSignal, Service, signal, WritableSignal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DashboardService } from '../dashboard/dashboard.service';
import { DragStateService } from '../dashboard/drag-state.service';
import { ConfigService } from '../config/config.service';

/**
 * The two side bars: actions on the right, alerts on the left. At most one is open, and neither opens while the
 * dashboard is edited or something is dragged. The alerts do not open while the notifications and the emergencies are both
 * disabled in the settings, and close when they become so: every way to open them (swipe, keyboard shortcut, floating
 * button) comes through here. Swipes only work where `swipesEnabled` says so.
 *
 * @example
 * inject(SidebarsService).toggleAlerts();
 */
@Service({ autoProvided: false })
export class SidebarsService {
  private readonly _dashboard = inject(DashboardService);
  private readonly _drag = inject(DragStateService);
  private readonly _config = inject(ConfigService);
  private readonly _phonePortrait = toSignal(inject(BreakpointObserver).observe(Breakpoints.HandsetPortrait));
  /** A phone is held upright: the alerts fill its screen. */
  public readonly phoneUpright = computed(() => !!this._phonePortrait()?.matches);
  /** The notifications and the emergencies are both disabled in the settings: their side bar has nothing to show. */
  private readonly alertsDisabled = computed(() => {
    const { disableEmergencies, disableNotifications } = this._config.settings.notificationConfig();
    return disableEmergencies && disableNotifications;
  });

  public readonly actionsOpen = signal(false);
  /** Closes when the alerts become disabled, from another device too: nothing is left to show. */
  public readonly alertsOpen = linkedSignal<boolean, boolean>({
    source: this.alertsDisabled,
    computation: (disabled, previous) => !disabled && (previous?.value ?? false)
  });
  /**
   * Swipes open and close the bars on a dashboard, and close a bar that is open on any page. On the other
   * pages they are off: a drag there is for the page (fields, sliders, scrolling), and the page has its own close button.
   */
  public readonly swipesEnabled = computed(() =>
    this._dashboard.isDashboardPage() || this.actionsOpen() || this.alertsOpen()
  );

  /** Opens or closes the actions. On a phone held upright, only opens them. */
  public toggleActions(): void {
    this.toggle(this.actionsOpen, this.alertsOpen);
  }

  /** Opens or closes the alerts. On a phone held upright, only opens them. Never while they are disabled. */
  public toggleAlerts(): void {
    if (this.alertsDisabled()) return;
    this.toggle(this.alertsOpen, this.actionsOpen);
  }

  /** A swipe to the left: closes the alerts when they are open, else opens or closes the actions. It takes a second swipe to go from one bar to the other. */
  public swipeLeft(): void {
    if (this.alertsOpen()) this.close();
    else this.toggleActions();
  }

  /** A swipe to the right: closes the actions when they are open, else opens or closes the alerts. */
  public swipeRight(): void {
    if (this.actionsOpen()) this.close();
    else this.toggleAlerts();
  }

  public close(): void {
    this.actionsOpen.set(false);
    this.alertsOpen.set(false);
  }

  private toggle(bar: WritableSignal<boolean>, other: WritableSignal<boolean>): void {
    if (this._dashboard.isEditMode() || this._drag.isDragging()) return;
    other.set(false);
    bar.update(isOpen => !isOpen || this.phoneUpright());
  }
}
