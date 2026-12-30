import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { type INotification, NotificationsService } from '../../core/notifications/notifications.service';
import type { ITheme } from '../../core/theme/theme.service';
import { WidgetRuntimeDirective } from '../../widget-kit/runtime/widget-runtime.directive';
import { WidgetZonesStatePanelComponent } from './widget-zones-state-panel.component';
import { DEFAULT_CONFIG, type ZonesStatePanelConfig } from './widget-zones-state-panel.config';

const notification = (path: string, state: string, message: string, context = 'self') =>
  ({ context, path, value: { state, message } }) as unknown as INotification;

describe('WidgetZonesStatePanelComponent', () => {
  it('shows the notification of the path of each control, of the own vessel only', () => {
    const control = (id: string, label: string, path: string | null) => ({ id, label, color: 'blue', path: { path, source: 'default', sampleTime: 500 } });
    const options = signal<ZonesStatePanelConfig>({
      ...DEFAULT_CONFIG, controls: [control('a', 'Depth', 'self.environment.depth.belowKeel'), control('b', 'Oil', null)]
    });
    const notifications = signal<INotification[]>([notification('notifications.environment.depth.belowKeel', 'alarm', 'Shallow')]);
    TestBed.configureTestingModule({
      providers: [
        { provide: WidgetRuntimeDirective, useValue: { options } },
        { provide: NotificationsService, useValue: { notifications } }
      ]
    });
    const fixture = TestBed.createComponent(WidgetZonesStatePanelComponent);
    fixture.componentRef.setInput('id', 'zones-1');
    fixture.componentRef.setInput('type', 'widget-zones-state-panel');
    fixture.componentRef.setInput('theme', {} as ITheme);
    const rows = () => {
      fixture.detectChanges();
      return [...fixture.nativeElement.querySelectorAll('[role=status]') as NodeListOf<HTMLElement>].map(row => row.getAttribute('aria-label'));
    };
    expect(rows()).toEqual(['Depth: Alarm, Shallow', 'Oil: --']);

    notifications.set([
      notification('notifications.environment.depth.belowKeel', 'normal', 'Deep'),
      notification('notifications.environment.depth.belowKeel', 'emergency', 'Aground', 'vessels.other')
    ]);
    expect(rows()).toEqual(['Depth: Normal, Deep', 'Oil: --']);

    // Turned off in the settings, there are no notifications: no old level stays.
    notifications.set([]);
    expect(rows()).toEqual(['Depth: --', 'Oil: --']);
  });
});
