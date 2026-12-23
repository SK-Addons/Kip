import { Component, computed, inject, input, linkedSignal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { isEqual } from 'lodash-es';
import { type INotification, NotificationsService } from '../../core/notifications/notifications.service';
import type { ITheme } from '../../core/theme/theme.service';
import { WidgetRuntimeDirective } from '../../core/widget/widget-runtime.directive';
import { WidgetLayoutComponent } from '../../widget-kit/layout/widget-layout/widget-layout.component';
import type { ZonesStatePanelConfig } from './widget-zones-state-panel.config';
import { type ZoneRow, ZoneStateRowComponent } from './zone-state-row/zone-state-row.component';

@Component({
  selector: 'widget-zones-state-panel',
  templateUrl: './widget-zones-state-panel.component.html',
  styleUrls: ['./widget-zones-state-panel.component.scss'],
  imports: [ZoneStateRowComponent, WidgetLayoutComponent]
})
export class WidgetZonesStatePanelComponent {
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  protected readonly runtime = inject(WidgetRuntimeDirective, { optional: true });
  private readonly notifications = toSignal<INotification[]>(inject(NotificationsService).observeNotifications());

  private readonly config = computed(() => this.runtime?.options() as ZonesStatePanelConfig | undefined);
  /** Name of the widget's colour. */
  protected readonly colorRole = computed(() => this.config()?.color ?? 'contrast');
  protected readonly displayName = computed(() => this.config()?.displayName ?? '');
  protected readonly showTitle = computed(() => this.config()?.showLabel !== false);

  /** The latest notification of each path of the user's own vessel. One that is gone leaves its last state. */
  private readonly latest = linkedSignal<INotification[] | undefined, ReadonlyMap<string, INotification['value']>>({
    source: this.notifications,
    computation: (notifications, previous) => new Map([
      ...previous?.value ?? [],
      ...(notifications ?? []).filter(({ context }) => context === 'self').map(({ path, value }) => [path, value] as const)
    ])
  });
  protected readonly rows = computed<(ZoneRow & { id: string })[]>(() => (this.config()?.controls ?? []).map(({ id, label, color, path }) => {
    // The config names the path in the vessel (`self.…`), a notification under `notifications.…`.
    const value = path.path ? this.latest().get(path.path.replace(/^self(\.|$)/, 'notifications$1')) : undefined;
    return { id, label, color, state: value?.state, message: value?.message };
  }), { equal: isEqual });
}
