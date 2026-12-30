import { inject, Injector, OnDestroy, Service } from '@angular/core';
import { Overlay, OverlayRef } from '@angular/cdk/overlay';
import { ComponentPortal } from '@angular/cdk/portal';
import { NotificationBadgeComponent } from '../../kip-ui/menus/notification-badge/notification-badge.component';

/**
 * Service that manages the floating button of the notifications, an overlay.
 *
 * Implementation notes:
 * - The badge is rendered in a CDK Overlay as a ComponentPortal so it is not
 *   nested inside GridStack-managed DOM. This prevents reparenting/detach bugs.
 * - The overlay container is created by the AppOverlayContainer provider and
 *   thus lives inside the application root stacking context.
 * - The service implements `OnDestroy` to guarantee disposal of the overlay
 *   if the service is torn down (important for tests and app teardown).
 */
@Service({ autoProvided: false })
export class NotificationOverlayService implements OnDestroy {
  private overlayRef: OverlayRef | null = null;
  private readonly overlay = inject(Overlay);
  private readonly injector = inject(Injector);

  open() {
    if (this.overlayRef) return;
    this.overlayRef = this.overlay.create({
      hasBackdrop: false,
      panelClass: 'notification-overlay-panel',
      positionStrategy: this.overlay.position().global().bottom('20px').left('20px'),
      scrollStrategy: this.overlay.scrollStrategies.reposition()
    });

    const portal = new ComponentPortal(NotificationBadgeComponent, null, this.injector);
    // The badge takes the focus, for the keyboard.
    this.overlayRef.attach(portal).instance.focus();
  }

  close() {
    // Defensive close: dispose overlay if present and always clear the reference
    // We swallow throwables from dispose() to avoid breaking caller flows where
    // overlay disposal may fail during shutdown.
    try {
      if (this.overlayRef) this.overlayRef.dispose();
    } catch (err) {
      console.warn('[NotificationOverlayService] dispose failed', err);
    } finally {
      this.overlayRef = null;
    }
  }

  ngOnDestroy(): void {
    this.close();
  }
}
